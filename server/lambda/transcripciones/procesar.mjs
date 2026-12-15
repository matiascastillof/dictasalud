import { GetObjectCommand } from '@aws-sdk/client-s3';
import { MAX_BYTES_JSON, ResultadoInvalido, extraer } from './resultado.mjs';

const NOMBRE_JOB = /^dictasalud-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const ESTADOS = new Set(['COMPLETED', 'FAILED']);

/** Error que pide reintentar el mensaje (vuelve a la cola; tras 3 intentos va a la DLQ). */
export class Reintentar extends Error {
  name = 'Reintentar';
}

const log = (evento, campos = {}) => console.log(JSON.stringify({ evento, ...campos })); // nunca texto clínico

/**
 * Procesa un mensaje de SQS cuyo cuerpo es el evento de EventBridge "Transcribe Job State Change".
 * Devuelve 'completada', 'fallida' o 'ignorado'. Lanza para reintentar.
 */
export async function procesarMensaje(cuerpo, { db, s3, bucket }) {
  let evento;
  try {
    evento = JSON.parse(cuerpo);
  } catch {
    log('mensaje_ignorado', { motivo: 'formato' });
    return 'ignorado';
  }
  const nombre = evento?.detail?.TranscriptionJobName;
  const estado = evento?.detail?.TranscriptionJobStatus;
  if (evento?.source !== 'aws.transcribe' || typeof nombre !== 'string' || !NOMBRE_JOB.test(nombre) || !ESTADOS.has(estado)) {
    log('mensaje_ignorado', { motivo: 'no_aplica' });
    return 'ignorado';
  }

  const { rows } = await db.query(
    'select id, profesional_id, estado, clave_resultado from public.transcripciones where nombre_job = $1',
    [nombre],
  );
  const fila = rows[0];
  if (!fila) {
    // Puede llegar antes de que la API confirme el inicio: se reintenta en vez de perderlo.
    throw new Reintentar('fila_no_encontrada');
  }
  if (fila.estado !== 'procesando') {
    log('mensaje_duplicado', { transcripcion_id: fila.id });
    return 'ignorado';
  }

  if (estado === 'FAILED') return cerrarFallida(db, fila, nombre, 'transcribe_fallo');

  const clave = fila.clave_resultado;
  if (!clave || !clave.startsWith(`transcripciones/${fila.profesional_id}/`)) {
    return cerrarFallida(db, fila, nombre, 'resultado_invalido');
  }
  const objeto = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: clave })); // error → reintento
  if (Number(objeto.ContentLength ?? 0) > MAX_BYTES_JSON) return cerrarFallida(db, fila, nombre, 'resultado_invalido');

  let resultado;
  try {
    resultado = extraer(Buffer.from(await objeto.Body.transformToByteArray()));
  } catch (err) {
    if (err instanceof ResultadoInvalido) return cerrarFallida(db, fila, nombre, 'resultado_invalido');
    throw err;
  }
  await db.query(
    `update public.transcripciones
        set estado = 'completada', texto = $1, duracion_seg = $2, finalizado_en = now()
      where nombre_job = $3 and estado = 'procesando'`,
    [resultado.texto, resultado.duracion, nombre],
  );
  log('transcripcion_completada', { transcripcion_id: fila.id });
  return 'completada';
}

async function cerrarFallida(db, fila, nombre, motivo) {
  await db.query(
    `update public.transcripciones set estado = 'fallida', motivo_fallo = $1, finalizado_en = now()
      where nombre_job = $2 and estado = 'procesando'`,
    [motivo, nombre],
  );
  log('transcripcion_fallida', { transcripcion_id: fila.id, motivo });
  return 'fallida';
}
