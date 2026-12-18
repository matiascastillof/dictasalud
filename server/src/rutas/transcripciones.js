import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { z } from 'zod';
import { DeleteObjectsCommand, GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { query, transaccion } from '../db.js';
import { ErrorHttp } from '../errores.js';
import { TIPOS_AUDIO, claveAudio, claveResultado, esAudio } from '../transcripcion/audio.js';
import { crearProveedorAws } from '../proveedores/transcripcion/aws.js';

export const OPCIONES_POR_DEFECTO = {
  cuotaDiaria: 60, // transcripciones creadas por día (hora de Chile) y profesional
  cuotaConcurrente: 2, // en proceso a la vez
  maxBytes: 100 * 1024 * 1024,
  expiraSeg: 120, // vigencia de la subida firmada (corta: después de /iniciar ya no debe servir)
  idioma: 'es-US', // Transcribe estándar (Medical solo existe en inglés)
  vocabulario: 'dictasalud-medico',
  zona: 'America/Santiago',
  informeAutomatico: false, // marcar la fila para que el worker arme el informe ordenado (sql/011)
};

const COLUMNAS = 'id, estado, creado_en, iniciado_en, finalizado_en, duracion_seg';
const ERRORES_PUBLICOS = { resultado_invalido: 'resultado_invalido' };

const esquemaCrear = z
  .object({
    content_type: z.string({ required_error: 'Falta el tipo de audio.' }).max(100),
    tamano_bytes: z.number({ required_error: 'Falta el tamaño del audio.' }).int().min(1, 'El audio está vacío.'),
    // false = sin informe ordenado automático (audios de «Grabar consulta», que tiene su propio botón).
    informe: z.boolean().optional(),
  })
  .strict();

const esquemaId = z.string().uuid();
const esquemaListado = z
  .object({
    limite: z.coerce.number().int().min(1).max(50).default(20),
    cursor: z.string().max(200).optional(),
  })
  .strict();

const agotado = (mensaje, codigo) => new ErrorHttp(429, mensaje, codigo);

/** Registro mínimo con solo Amazon Transcribe (pruebas y despliegues sin src/proveedores). */
function soloAws(aws) {
  return { transcripcion: () => aws, activo: 'aws', respaldo: null };
}

/** Borra lo que el proveedor guarde del trabajo. No es crítico: un fallo solo se registra. */
async function limpiarTrabajo(provs, nombre, id) {
  try {
    await provs.transcripcion(nombre).limpiar(id);
  } catch (err) {
    console.error('No se pudo limpiar el trabajo en el proveedor:', nombre, err?.name);
  }
}

/** Los errores del SDK de AWS se informan como servicio no disponible, sin detalles internos. */
function esErrorAws(err) {
  return Boolean(err?.$metadata) || err?.name === 'TimeoutError';
}

function idDesde(req) {
  const r = esquemaId.safeParse(req.params.id);
  if (!r.success) throw new ErrorHttp(404, 'No encontramos esa transcripción.', 'no_encontrada');
  return r.data;
}

function codificarCursor(fila) {
  return Buffer.from(`${new Date(fila.creado_en).toISOString()}|${fila.id}`).toString('base64url');
}

function decodificarCursor(cursor) {
  const [fecha, id] = Buffer.from(cursor, 'base64url').toString('utf8').split('|');
  const ms = Date.parse(fecha ?? '');
  if (!Number.isFinite(ms) || !esquemaId.safeParse(id).success || !/Z$/.test(fecha)) {
    throw new ErrorHttp(400, 'Datos no válidos.', 'datos_invalidos');
  }
  return [new Date(ms).toISOString(), id];
}

// Una fila 'pendiente_subida' con iniciado_en reciente está siendo iniciada por otra petición
// (reserva mientras se llama a S3 y Transcribe sin transacción abierta). Vence sola a los 2 min.
// coalesce: con iniciado_en en null la comparación da NULL, y "not NULL" dejaba la fila fuera del
// borrado (respondía 409 «Espera a que termine» para audios que nunca se subieron).
const RESERVADA =
  "(estado = 'pendiente_subida' and coalesce(iniciado_en > now() - interval '2 minutes', false))";

const OCUPADO = () => new ErrorHttp(429, 'Ya hay otra operación en curso. Inténtalo en unos segundos.', 'ocupado');

/**
 * Serializa las operaciones con cuota de un mismo profesional sin hacer esperar a nadie:
 * si otra petición suya tiene el bloqueo, responde 429 al instante. Así una ráfaga de un
 * solo usuario no puede ocupar todas las conexiones de la base.
 */
async function bloquearProfesional(c, id) {
  await c.query("set local lock_timeout = '2s'");
  const { rows } = await c.query("select pg_try_advisory_xact_lock(hashtext('transcripcion:' || $1)) as ok", [id]);
  if (!rows[0].ok) throw OCUPADO();
  const { rowCount } = await c.query('select 1 from public.profesionales where id = $1', [id]);
  if (!rowCount) throw new ErrorHttp(403, 'Completa tu ficha antes de transcribir.', 'sin_perfil');
}

/** Ejecuta la transacción y traduce un bloqueo que no se obtuvo a tiempo en 429. */
async function transaccionCorta(fn) {
  try {
    return await transaccion(fn);
  } catch (err) {
    if (err?.code === '55P03') throw OCUPADO(); // lock_not_available
    throw err;
  }
}

/**
 * Transcripción de audios. El motor (Amazon Transcribe, Groq, ...) lo pone src/proveedores/.
 * - s3: cliente del SDK. bucket: bucket de audios (se borra a diario).
 * - proveedores: registro de src/proveedores/index.js. Sin él, solo Amazon Transcribe con `transcribe`.
 * - firmar: crea la subida firmada (se reemplaza en las pruebas).
 */
export function rutasTranscripciones({ s3, transcribe, bucket, proveedores, firmar = createPresignedPost, opciones = {} }) {
  const o = { ...OPCIONES_POR_DEFECTO, ...opciones };
  const provs = proveedores ?? soloAws(crearProveedorAws({ transcribe, bucket, idioma: o.idioma, vocabulario: o.vocabulario }));
  const r = Router();

  // Respuestas con datos clínicos: que ningún navegador ni proxy las guarde.
  r.use('/transcripciones', (_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  // 1. Crea la transcripción y entrega la subida firmada: clave exacta, tipo y tamaño máximo fijos.
  r.post('/transcripciones', async (req, res) => {
    const datos = esquemaCrear.parse(req.body ?? {});
    if (!TIPOS_AUDIO[datos.content_type]) {
      throw new ErrorHttp(415, 'Formato de audio no admitido. Usa MP3, M4A, WAV, WEBM, OGG o FLAC.', 'formato_invalido');
    }
    if (datos.tamano_bytes > o.maxBytes) {
      throw new ErrorHttp(413, `El audio supera los ${Math.round(o.maxBytes / 1024 / 1024)} MB.`, 'muy_grande');
    }
    const profesional = req.usuario.id;
    const id = randomUUID();
    const clave = claveAudio(profesional, id, datos.content_type);
    const sinInforme = o.informeAutomatico && datos.informe === false;

    // La firma se hace antes de abrir la transacción: puede necesitar renovar credenciales (red).
    let subida;
    try {
      subida = await firmar(s3, {
        Bucket: bucket,
        Key: clave,
        Fields: { 'Content-Type': datos.content_type },
        Conditions: [
          { bucket },
          ['eq', '$key', clave],
          ['eq', '$Content-Type', datos.content_type],
          ['content-length-range', 1, o.maxBytes],
        ],
        Expires: o.expiraSeg,
      });
    } catch (err) {
      if (esErrorAws(err) || err?.name === 'CredentialsProviderError') {
        throw new ErrorHttp(503, 'No pudimos preparar la subida. Inténtalo nuevamente.', 'no_disponible');
      }
      throw err;
    }

    const respuesta = await transaccionCorta(async (c) => {
      await bloquearProfesional(c, profesional);
      const { rows } = await c.query(
        `insert into public.consumo_transcripcion (profesional_id, dia, creadas)
         values ($1, (now() at time zone $2)::date, 1)
         on conflict (profesional_id, dia) do update set creadas = public.consumo_transcripcion.creadas + 1
         returning creadas`,
        [profesional, o.zona],
      );
      if (rows[0].creadas > o.cuotaDiaria) {
        throw agotado('Alcanzaste el máximo de transcripciones de hoy.', 'cuota_diaria');
      }
      const fila = await c.query(
        `insert into public.transcripciones (id, profesional_id, clave_audio, content_type, tamano_bytes${sinInforme ? ', informe_estado' : ''})
         values ($1, $2, $3, $4, $5${sinInforme ? ", 'omitido'" : ''}) returning id, estado`,
        [id, profesional, clave, datos.content_type, datos.tamano_bytes],
      );
      return { ...fila.rows[0], subida: { url: subida.url, campos: subida.fields }, expira_en: o.expiraSeg };
    });
    res.status(201).json(respuesta);
  });

  // 2. Verifica el audio subido e inicia la transcripción con el proveedor activo.
  //    Las llamadas a S3 y el proveedor se hacen SIN transacción abierta: si AWS tarda o frena
  //    (ThrottlingException), la base no corta la conexión ni se agota el pool.
  //    a) transacción corta: valida estado y cuota, y reserva la fila (iniciado_en = now()).
  //    b) S3 + proveedor (Transcribe arranca; Groq solo deja la fila en cola), sin base.
  //    c) consulta corta: pasa a 'procesando'. Si AWS falla, se libera la reserva.
  r.post('/transcripciones/:id/iniciar', async (req, res) => {
    const id = idDesde(req);
    const profesional = req.usuario.id;
    const t = await transaccionCorta(async (c) => {
      await bloquearProfesional(c, profesional);
      const { rows } = await c.query(
        `select id, estado, clave_audio, content_type, ${RESERVADA} as reservada from public.transcripciones
         where id = $1 and profesional_id = $2 for update`,
        [id, profesional],
      );
      const fila = rows[0];
      if (!fila) throw new ErrorHttp(404, 'No encontramos esa transcripción.', 'no_encontrada');
      if (fila.estado !== 'pendiente_subida') {
        throw new ErrorHttp(409, 'Esta transcripción ya fue iniciada.', 'estado_invalido');
      }
      if (fila.reservada) throw OCUPADO(); // otra petición la está iniciando
      const enProceso = await c.query(
        `select count(*)::int as n from public.transcripciones
          where profesional_id = $1 and (estado = 'procesando' or ${RESERVADA})`,
        [profesional],
      );
      if (enProceso.rows[0].n >= o.cuotaConcurrente) {
        throw agotado('Ya tienes transcripciones en proceso. Espera a que terminen.', 'cuota_concurrente');
      }
      await c.query('update public.transcripciones set iniciado_en = now() where id = $1 and profesional_id = $2', [
        id,
        profesional,
      ]);
      return fila;
    });

    const liberar = () =>
      query(
        `update public.transcripciones set iniciado_en = null
          where id = $1 and profesional_id = $2 and estado = 'pendiente_subida'`,
        [id, profesional],
      ).catch((err) => console.error('No se pudo liberar la reserva de inicio:', err?.code ?? err?.message));

    const proveedor = provs.transcripcion();
    let tamano;
    let trabajo;
    try {
      let cabecera;
      try {
        cabecera = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: t.clave_audio }));
      } catch (err) {
        // Sin s3:ListBucket, S3 responde 403 (no 404) cuando el objeto no existe.
        const codigo = err?.$metadata?.httpStatusCode;
        if (err?.name === 'NotFound' || err?.name === 'NoSuchKey' || codigo === 404 || codigo === 403) {
          throw new ErrorHttp(422, 'Aún no se ha subido el audio.', 'audio_no_subido');
        }
        throw err;
      }
      tamano = Number(cabecera.ContentLength ?? 0);
      if (!(tamano > 0 && tamano <= o.maxBytes)) {
        throw new ErrorHttp(422, 'El tamaño del audio no es válido.', 'audio_invalido');
      }
      const inicio = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: t.clave_audio, Range: 'bytes=0-63' }));
      const bytes = Buffer.from(await inicio.Body.transformToByteArray());
      if (cabecera.ContentType !== t.content_type || !esAudio(bytes, t.content_type)) {
        throw new ErrorHttp(422, 'El archivo no es un audio válido.', 'audio_invalido');
      }
      // Amazon Transcribe arranca aquí; Groq solo deja la fila en cola para el worker.
      trabajo = await proveedor.iniciar({ id, profesional, claveAudio: t.clave_audio, contentType: t.content_type });
    } catch (err) {
      await liberar();
      if (err instanceof ErrorHttp) throw err;
      if (esErrorAws(err)) {
        console.error(`${proveedor.nombre}/S3 no disponible al iniciar:`, err.name);
        throw new ErrorHttp(503, 'No pudimos iniciar la transcripción. Inténtalo nuevamente.', 'no_disponible');
      }
      throw err;
    }

    const act = await query(
      `update public.transcripciones
          set estado = 'procesando', nombre_job = $1, clave_resultado = $2, tamano_bytes = $3, iniciado_en = now(),
              proveedor = $6, intentos = 0, reintentar_en = null${o.informeAutomatico ? ", informe_estado = coalesce(informe_estado, 'pendiente')" : ''}
        where id = $4 and profesional_id = $5 and estado = 'pendiente_subida'
      returning id, estado`,
      [trabajo.nombreJob, trabajo.claveResultado, tamano, id, profesional, proveedor.nombre],
    );
    if (!act.rows[0]) throw new ErrorHttp(409, 'Esta transcripción ya fue iniciada.', 'estado_invalido');
    res.status(202).json(act.rows[0]);
  });

  // 3. Listado propio, del más reciente al más antiguo, con cursor.
  r.get('/transcripciones', async (req, res) => {
    const { limite, cursor } = esquemaListado.parse(req.query);
    const params = [req.usuario.id, limite + 1];
    let filtro = '';
    if (cursor) {
      const [fecha, id] = decodificarCursor(cursor);
      params.push(fecha, id);
      filtro = 'and (creado_en, id) < ($3::timestamptz, $4::uuid)';
    }
    const { rows } = await query(
      `select ${COLUMNAS} from public.transcripciones
        where profesional_id = $1 ${filtro}
        order by creado_en desc, id desc limit $2`,
      params,
    );
    const hayMas = rows.length > limite;
    const items = rows.slice(0, limite);
    res.json({ items, siguiente: hayMas ? codificarCursor(items[items.length - 1]) : null });
  });

  // 4. Detalle propio; el texto solo cuando está completada.
  r.get('/transcripciones/:id', async (req, res) => {
    const id = idDesde(req);
    const { rows } = await query(
      `select ${COLUMNAS}, texto, motivo_fallo${o.informeAutomatico ? ', informe_estado, informe' : ''}
         from public.transcripciones where id = $1 and profesional_id = $2`,
      [id, req.usuario.id],
    );
    const t = rows[0];
    if (!t) throw new ErrorHttp(404, 'No encontramos esa transcripción.', 'no_encontrada');
    const { motivo_fallo: motivo, texto, informe, informe_estado: informeEstado, ...resto } = t;
    const completada = t.estado === 'completada';
    res.json({
      ...resto,
      texto: completada ? texto : null,
      // Informe ordenado automático (sql/011): null en filas antiguas o si está apagado.
      informe_estado: completada ? (informeEstado ?? null) : null,
      informe: completada && informeEstado === 'listo' ? informe : null,
      error: t.estado === 'fallida' ? (ERRORES_PUBLICOS[motivo] ?? 'transcripcion_fallida') : null,
    });
  });

  // 5. Borra la fila y sus archivos en S3 (no mientras se procesa ni mientras se inicia).
  //    Las llamadas a AWS van fuera de toda transacción.
  r.delete('/transcripciones/:id', async (req, res) => {
    const id = idDesde(req);
    const profesional = req.usuario.id;
    const { rows } = await query(
      `select estado, clave_audio, proveedor, ${RESERVADA} as reservada from public.transcripciones
        where id = $1 and profesional_id = $2`,
      [id, profesional],
    );
    const t = rows[0];
    if (!t) throw new ErrorHttp(404, 'No encontramos esa transcripción.', 'no_encontrada');
    if (t.estado === 'procesando') {
      throw new ErrorHttp(409, 'Espera a que termine la transcripción para borrarla.', 'estado_invalido');
    }
    if (t.reservada) throw OCUPADO();

    // La clave del resultado es determinista: se borra aunque la fila no alcanzara a registrarla.
    const claves = [t.clave_audio, claveResultado(profesional, id)].map((Key) => ({ Key }));
    try {
      const r2 = await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects: claves, Quiet: true } }));
      if (r2.Errors?.length) throw Object.assign(new Error('s3'), { $metadata: {} });
    } catch (err) {
      if (esErrorAws(err)) throw new ErrorHttp(503, 'No pudimos borrar el audio. Inténtalo nuevamente.', 'no_disponible');
      throw err;
    }
    const borrada = await query(
      `delete from public.transcripciones
        where id = $1 and profesional_id = $2 and estado <> 'procesando' and not ${RESERVADA}`,
      [id, profesional],
    );
    if (!borrada.rowCount) {
      // Alguien la inició entre medio (el audio ya no está: el proveedor fallará y el barrido la cierra).
      throw new ErrorHttp(409, 'Espera a que termine la transcripción para borrarla.', 'estado_invalido');
    }
    // No crítico y fuera de la base: si AWS lo frena, no retiene ninguna conexión.
    await limpiarTrabajo(provs, t.proveedor, id);
    res.status(204).end();
  });

  return r;
}
