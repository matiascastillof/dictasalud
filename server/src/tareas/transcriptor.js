import { setTimeout as esperar } from 'node:timers/promises';
import { query } from '../db.js';
import { ErrorProveedor } from '../proveedores/errores.js';
import { procesarInformeUno } from './informeAudio.js';

/**
 * Worker de transcripción para los proveedores que responden en el momento (modo "worker", como Groq).
 * Corre en el EC2 como servicio aparte (deploy/dictasalud-transcriptor.service): la Lambda no puede
 * llamar a Groq porque vive en una VPC sin salida a internet, y la API no debe esperar a Groq dentro
 * de la petición HTTP.
 *
 * Cola = la propia tabla: filas en 'procesando' con proveedor del worker. Cada toma suma un intento y
 * deja reintentar_en 10 minutos adelante como arriendo; si el worker se cae, otro la retoma al vencer.
 * Nunca registra texto clínico.
 */
export const MAX_INTENTOS = 3;
const ARRIENDO = '10 minutes';
const log = (evento, campos = {}) => console.log(JSON.stringify({ evento, ...campos }));

/**
 * Lo mínimo para diagnosticar un error inesperado sin registrar datos clínicos: tipo, código y dónde
 * ocurrió. El mensaje de PostgreSQL puede citar valores, así que de él solo va el código SQLSTATE.
 */
export function detalleSeguro(err) {
  const lugar = String(err?.stack ?? '')
    .split('\n')
    .slice(1, 3)
    .map((l) => l.trim().replace(/\(?file:\/\/[^)]*\/(src|node_modules)\//, '$1/').replace(/\)$/, ''))
    .join(' < ');
  return {
    tipo: err?.name ?? typeof err,
    codigo_error: err?.code ?? err?.$metadata?.httpStatusCode ?? null,
    ...(err?.code && /^[0-9A-Z]{5}$/.test(err.code) ? {} : { mensaje: String(err?.message ?? '').slice(0, 160) }),
    lugar,
  };
}

/** Toma la siguiente fila disponible del proveedor (o null si no hay). */
export async function tomarSiguiente(proveedor) {
  const { rows } = await query(
    `update public.transcripciones t
        set intentos = least(t.intentos + 1, 20), reintentar_en = now() + interval '${ARRIENDO}'
      where t.id = (
        select id from public.transcripciones
         where estado = 'procesando' and proveedor = $1 and (reintentar_en is null or reintentar_en <= now())
         order by iniciado_en
         for update skip locked
         limit 1)
    returning t.id, t.profesional_id, t.clave_audio, t.content_type, t.intentos`,
    [proveedor],
  );
  return rows[0] ?? null;
}

async function completar(fila, proveedor, { texto, duracion }) {
  const r = await query(
    `update public.transcripciones
        set estado = 'completada', texto = $2, duracion_seg = $3, finalizado_en = now(), reintentar_en = null
      where id = $1 and estado = 'procesando' and proveedor = $4`,
    [fila.id, texto, duracion, proveedor],
  );
  return r.rowCount === 1;
}

async function fallar(fila, proveedor, motivo) {
  await query(
    `update public.transcripciones
        set estado = 'fallida', motivo_fallo = $2, finalizado_en = now(), reintentar_en = null
      where id = $1 and estado = 'procesando' and proveedor = $3`,
    [fila.id, motivo, proveedor],
  );
}

/** Pasa la fila al proveedor de respaldo (por ejemplo, Amazon Transcribe). Devuelve true si lo logró. */
async function pasarARespaldo(fila, proveedor, respaldo) {
  try {
    const trabajo = await respaldo.iniciar({
      id: fila.id,
      profesional: fila.profesional_id,
      claveAudio: fila.clave_audio,
      contentType: fila.content_type,
    });
    const r = await query(
      `update public.transcripciones
          set proveedor = $2, nombre_job = $3, clave_resultado = $4, intentos = 0, reintentar_en = null, iniciado_en = now()
        where id = $1 and estado = 'procesando' and proveedor = $5`,
      [fila.id, respaldo.nombre, trabajo.nombreJob, trabajo.claveResultado, proveedor],
    );
    return r.rowCount === 1;
  } catch (err) {
    log('respaldo_fallido', { transcripcion_id: fila.id, respaldo: respaldo.nombre, tipo: err?.name });
    return false;
  }
}

/**
 * Procesa una fila del proveedor `nombre`. Devuelve 'vacio', 'completada', 'reintento', 'respaldo' o 'fallida'.
 * Los errores de la base se propagan (el bucle espera y vuelve a intentar).
 */
export async function procesarUno({ provs, nombre = 'groq', maxIntentos = MAX_INTENTOS }) {
  const fila = await tomarSiguiente(nombre);
  if (!fila) return 'vacio';
  const proveedor = provs.transcripcion(nombre);
  const inicio = Date.now();

  let motivo = 'proveedor_fallo';
  if (fila.intentos <= maxIntentos) {
    try {
      const resultado = await proveedor.transcribir({ id: fila.id, claveAudio: fila.clave_audio, contentType: fila.content_type });
      const ok = await completar(fila, nombre, resultado);
      log(ok ? 'transcripcion_completada' : 'transcripcion_ya_cerrada', {
        transcripcion_id: fila.id,
        proveedor: nombre,
        ms: Date.now() - inicio,
        segundos_audio: resultado.duracion,
      });
      return 'completada';
    } catch (err) {
      const e = err instanceof ErrorProveedor ? err : new ErrorProveedor('error_interno', { reintentable: true });
      log('transcripcion_error', {
        transcripcion_id: fila.id,
        proveedor: nombre,
        codigo: e.codigo,
        intento: fila.intentos,
        // Solo para errores internos: tipo y código (AWS, red o PostgreSQL), nunca el texto clínico.
        ...(err instanceof ErrorProveedor ? {} : detalleSeguro(err)),
      });
      if (e.reintentable && fila.intentos < maxIntentos) {
        const espera = e.esperaSeg ?? 30 * 2 ** (fila.intentos - 1); // 30 s, 60 s, ...
        await query(
          `update public.transcripciones set reintentar_en = now() + make_interval(secs => $2)
            where id = $1 and estado = 'procesando' and proveedor = $3`,
          [fila.id, espera, nombre],
        );
        return 'reintento';
      }
      if (e.codigo.endsWith('respuesta_invalida')) motivo = 'resultado_invalido';
    }
  }

  const respaldo = provs.respaldo ? provs.transcripcion(provs.respaldo) : null;
  if (respaldo && respaldo.nombre !== nombre && (await pasarARespaldo(fila, nombre, respaldo))) {
    log('transcripcion_a_respaldo', { transcripcion_id: fila.id, de: nombre, a: respaldo.nombre });
    return 'respaldo';
  }
  await fallar(fila, nombre, motivo);
  log('transcripcion_fallida', { transcripcion_id: fila.id, proveedor: nombre, motivo });
  return 'fallida';
}

/**
 * Bucle principal: `concurrencia` tomas en paralelo; duerme `pausaMs` cuando las colas están vacías.
 * Primero el audio (lo que el profesional está esperando) y, si no hay, los informes pendientes
 * (sql/011). `informe` = opciones de procesarInformeUno, o null para no armar informes.
 */
export async function correr({ provs, nombre = 'groq', concurrencia = 2, pausaMs = 2000, senal, informe = null }) {
  const hilo = async () => {
    while (!senal?.aborted) {
      try {
        let r = await procesarUno({ provs, nombre });
        if (r === 'vacio' && informe) r = await procesarInformeUno(informe);
        if (r === 'vacio') await esperar(pausaMs, null, { signal: senal }).catch(() => {});
      } catch (err) {
        log('worker_error', { tipo: err?.name, codigo: err?.code });
        await esperar(5000, null, { signal: senal }).catch(() => {});
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, concurrencia) }, hilo));
}

// Ejecución directa: node src/tareas/transcriptor.js (servicio dictasalud-transcriptor)
if (import.meta.url === `file://${process.argv[1]}`) {
  // Usuario propio de la base (puede escribir el texto; el de la API no): lo elige config.js cuando
  // DICTASALUD_PROCESO=transcriptor, que pone el servicio. Sin eso, el worker no arranca.
  const { S3Client } = await import('@aws-sdk/client-s3');
  const { TranscribeClient } = await import('@aws-sdk/client-transcribe');
  const { SecretsManagerClient } = await import('@aws-sdk/client-secrets-manager');
  const { config } = await import('../config.js');
  const { iniciarDb, cerrarDb } = await import('../db.js');
  const { crearProveedores } = await import('../proveedores/index.js');

  if (config.proceso !== 'transcriptor') {
    log('worker_mal_configurado', { motivo: 'falta DICTASALUD_PROCESO=transcriptor', usuario_bd: config.db.user });
    process.exit(1);
  }
  await iniciarDb();
  const { BedrockRuntimeClient } = await import('@aws-sdk/client-bedrock-runtime');
  const provs = crearProveedores({
    config,
    s3: new S3Client({ region: config.region }),
    transcribe: new TranscribeClient({ region: config.region }),
    bedrock: new BedrockRuntimeClient({ region: config.region }),
    secretos: new SecretsManagerClient({ region: config.region }),
  });
  // Informe ordenado automático de los audios subidos (INFORME_AUDIO=0 lo apaga).
  const informe = config.informe.automatico
    ? { proveedor: () => provs.informe(), cuotaDiaria: config.informe.cuotaDiaria }
    : null;
  const control = new AbortController();
  const parar = () => control.abort();
  process.on('SIGTERM', parar);
  process.on('SIGINT', parar);
  log('worker_iniciado', { proveedor: 'groq', concurrencia: config.groq.concurrencia, respaldo: provs.respaldo, usuario_bd: config.db.user, informe_automatico: Boolean(informe) });
  // Procesa la cola de Groq aunque el proveedor activo ya sea aws: así terminan los trabajos en curso.
  await correr({ provs, nombre: 'groq', concurrencia: config.groq.concurrencia, senal: control.signal, informe });
  await cerrarDb();
  log('worker_detenido');
}
