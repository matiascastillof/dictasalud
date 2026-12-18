import { query } from '../db.js';
import { ErrorProveedor } from '../proveedores/errores.js';
import { estructurarInforme } from '../proveedores/informe/index.js';
import { SISTEMA, esquemaInforme, mensajeUsuario } from '../ia/informe.js';
import { consumoEnBd, MAX_CARACTERES } from '../rutas/informes.js';

/**
 * Informe ordenado automático para los audios subidos (sql/011). Lo corre el worker
 * (dictasalud-transcriptor) en sus ratos libres: toma transcripciones 'completada' con
 * informe_estado = 'pendiente' (de Groq o de Amazon Transcribe), le pide el informe al proveedor de
 * informe activo y lo guarda en la fila. Mismo prompt, esquema y cuota diaria que «Ordenar con IA».
 *
 * Igual que la cola de audio: for update skip locked, un arriendo de 10 minutos y hasta 3 intentos.
 * Nunca registra texto clínico.
 */
export const MAX_INTENTOS_INFORME = 3;
export const MIN_CARACTERES_INFORME = 20;
const ARRIENDO = '10 minutes';
const log = (evento, campos = {}) => console.log(JSON.stringify({ evento, ...campos }));

/** Toma la siguiente transcripción terminada que espera su informe (o null si no hay). */
export async function tomarInformePendiente() {
  const { rows } = await query(
    `update public.transcripciones t
        set informe_intentos = least(t.informe_intentos + 1, 20), informe_reintentar_en = now() + interval '${ARRIENDO}'
      where t.id = (
        select id from public.transcripciones
         where estado = 'completada' and informe_estado = 'pendiente'
           and (informe_reintentar_en is null or informe_reintentar_en <= now())
         order by finalizado_en
         for update skip locked
         limit 1)
    returning t.id, t.profesional_id, t.texto, t.informe_intentos`,
  );
  return rows[0] ?? null;
}

async function cerrar(id, estado, informe = null) {
  await query(
    `update public.transcripciones
        set informe_estado = $2, informe = $3, informe_reintentar_en = null
      where id = $1 and informe_estado = 'pendiente'`,
    [id, estado, informe],
  );
}

/**
 * Procesa un informe pendiente. Devuelve 'vacio', 'listo', 'reintento', 'fallido' u 'omitido'.
 * - proveedor(): el proveedor de informe activo (src/proveedores, INFORME_PROVEEDOR).
 * - consumo: dónde se cuentan las llamadas (la base; se reemplaza en las pruebas).
 */
export async function procesarInformeUno({
  proveedor,
  cuotaDiaria = 60,
  consumo = consumoEnBd(),
  maxIntentos = MAX_INTENTOS_INFORME,
  maxTokens = 8000,
}) {
  const fila = await tomarInformePendiente();
  if (!fila) return 'vacio';

  const largo = (fila.texto ?? '').trim().length;
  if (largo < MIN_CARACTERES_INFORME || largo > MAX_CARACTERES) {
    await cerrar(fila.id, 'omitido');
    log('informe_audio_omitido', { transcripcion_id: fila.id, motivo: largo ? 'largo_fuera_de_rango' : 'sin_texto' });
    return 'omitido';
  }

  // Se cuenta una sola vez por transcripción (en el primer intento), igual que un clic en «Ordenar con IA».
  let dia = null;
  if (fila.informe_intentos === 1) {
    const cuenta = await consumo.contar(fila.profesional_id);
    dia = cuenta.dia;
    if (cuenta.llamadas > cuotaDiaria) {
      await cerrar(fila.id, 'omitido');
      log('informe_audio_omitido', { transcripcion_id: fila.id, motivo: 'cuota_diaria' });
      return 'omitido';
    }
  }

  const uso = { entrada: 0, salida: 0, informado: false };
  const inicio = Date.now();
  let p;
  try {
    p = proveedor();
    const r = await estructurarInforme(p, {
      sistema: SISTEMA,
      texto: mensajeUsuario(fila.texto),
      validar: (o) => esquemaInforme.parse(o),
      maxTokens,
      alUso: ({ entrada, salida }) => {
        uso.entrada += entrada ?? 0;
        uso.salida += salida ?? 0;
        uso.informado = true;
      },
    });
    await cerrar(fila.id, 'listo', JSON.stringify(r.informe));
    log('informe_audio_listo', { transcripcion_id: fila.id, proveedor: r.proveedor, ms: Date.now() - inicio, tokens: uso.entrada + uso.salida });
    return 'listo';
  } catch (err) {
    const e = err instanceof ErrorProveedor ? err : new ErrorProveedor('error_interno', { reintentable: true });
    log('informe_audio_error', {
      transcripcion_id: fila.id,
      proveedor: p?.nombre ?? null,
      codigo: e.codigo,
      intento: fila.informe_intentos,
      ...(err instanceof ErrorProveedor ? {} : { tipo: err?.name, codigo_error: err?.code ?? null }),
    });
    if (e.reintentable && fila.informe_intentos < maxIntentos) {
      const espera = e.esperaSeg ?? 30 * 2 ** (fila.informe_intentos - 1); // 30 s, 60 s, ...
      await query(
        `update public.transcripciones set informe_reintentar_en = now() + make_interval(secs => $2)
          where id = $1 and informe_estado = 'pendiente'`,
        [fila.id, espera],
      );
      return 'reintento';
    }
    await cerrar(fila.id, 'fallido');
    return 'fallido';
  } finally {
    if (uso.informado && dia) {
      await Promise.resolve()
        .then(() => consumo.tokens(fila.profesional_id, dia, uso.entrada, uso.salida))
        .catch((e) => log('informe_audio_consumo_error', { codigo_error: e?.code ?? null }));
    }
  }
}
