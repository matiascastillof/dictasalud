import { DeleteObjectsCommand, S3Client } from '@aws-sdk/client-s3';
import { GetTranscriptionJobCommand, TranscribeClient } from '@aws-sdk/client-transcribe';
import { query } from '../db.js';
import { claveResultado } from '../transcripcion/audio.js';

/**
 * Mantenimiento periódico (timer de systemd cada 15 min):
 * - pendiente_subida con más de 1 h → expirada, y borra el audio si alcanzó a subirse.
 * - procesando con Amazon Transcribe por más de 2 h → consulta Transcribe y marca fallida si corresponde.
 * - procesando con un proveedor de worker (Groq) por más de 1 h → fallida (tiempo_agotado).
 * La Lambda no puede consultar Transcribe porque no tiene salida a internet.
 */
export async function barrer({ s3, transcribe, bucket }) {
  const expiradas = await query(
    `update public.transcripciones set estado = 'expirada', finalizado_en = now()
      where estado = 'pendiente_subida' and creado_en < now() - interval '1 hour'
    returning id, profesional_id, clave_audio`,
  );
  // Borra el audio y también el resultado, por si Transcribe alcanzó a correr sin que la fila lo registrara.
  const claves = expiradas.rows.flatMap((f) => [f.clave_audio, claveResultado(f.profesional_id, f.id)]);
  for (let i = 0; i < claves.length; i += 1000) {
    const Objects = claves.slice(i, i + 1000).map((Key) => ({ Key }));
    const r = await s3.send(new DeleteObjectsCommand({ Bucket: bucket, Delete: { Objects, Quiet: true } }));
    if (r?.Errors?.length) console.error(JSON.stringify({ evento: 'borrado_incompleto', errores: r.Errors.length }));
  }

  // Proveedores con worker (Groq): el worker reintenta; si en 1 h no terminó, se cierra.
  const vencidas = await query(
    `update public.transcripciones set estado = 'fallida', motivo_fallo = 'tiempo_agotado', finalizado_en = now(),
            reintentar_en = null
      where estado = 'procesando' and proveedor <> 'aws' and iniciado_en < now() - interval '1 hour'`,
  );

  const atrasadas = await query(
    `select nombre_job from public.transcripciones
      where estado = 'procesando' and proveedor = 'aws' and nombre_job is not null
        and iniciado_en < now() - interval '2 hours'
      order by iniciado_en limit 100`,
  );
  let fallidas = 0;
  for (const { nombre_job: nombre } of atrasadas.rows) {
    let estado = null;
    try {
      const r = await transcribe.send(new GetTranscriptionJobCommand({ TranscriptionJobName: nombre }));
      estado = r.TranscriptionJob?.TranscriptionJobStatus ?? null;
    } catch (err) {
      if (err?.name !== 'BadRequestException' && err?.name !== 'NotFoundException') throw err;
    }
    if (estado === 'QUEUED' || estado === 'IN_PROGRESS') continue;
    // COMPLETED sin guardar significa que el mensaje quedó en la DLQ: se libera la cuota y se avisa.
    const motivo = estado === 'COMPLETED' ? 'sin_procesar' : 'transcribe_fallo';
    const r = await query(
      `update public.transcripciones set estado = 'fallida', motivo_fallo = $1, finalizado_en = now()
        where nombre_job = $2 and estado = 'procesando'`,
      [motivo, nombre],
    );
    fallidas += r.rowCount;
    if (estado === 'COMPLETED') console.error(JSON.stringify({ evento: 'resultado_sin_procesar', job: nombre }));
  }
  return { expiradas: expiradas.rowCount, fallidas: fallidas + vencidas.rowCount };
}

// Ejecución directa: node src/tareas/barrer.js
if (import.meta.url === `file://${process.argv[1]}`) {
  const { config } = await import('../config.js');
  const { iniciarDb, cerrarDb } = await import('../db.js');
  await iniciarDb();
  try {
    const r = await barrer({
      s3: new S3Client({ region: config.region }),
      transcribe: new TranscribeClient({ region: config.region }),
      bucket: config.transcripcion.bucketAudios,
    });
    console.log(JSON.stringify({ evento: 'barrido', ...r }));
  } finally {
    await cerrarDb();
  }
}
