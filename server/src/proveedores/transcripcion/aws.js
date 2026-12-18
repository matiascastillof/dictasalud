import {
  DeleteTranscriptionJobCommand,
  GetTranscriptionJobCommand,
  StartTranscriptionJobCommand,
} from '@aws-sdk/client-transcribe';
import { TIPOS_AUDIO, claveResultado, nombreJob } from '../../transcripcion/audio.js';

/**
 * Amazon Transcribe estándar (batch). Modo "evento": al terminar, EventBridge → SQS → Lambda
 * guarda el texto en RDS (lambda/transcripciones). El audio no sale de AWS.
 *
 * Contrato de un proveedor de transcripción:
 *   nombre, modo ('evento' | 'worker'), externo (true si el audio sale de AWS),
 *   iniciar({ id, profesional, claveAudio, contentType }) → { nombreJob, claveResultado },
 *   transcribir({ id, claveAudio, contentType }) → { texto, duracion }   (solo modo 'worker'),
 *   estado(nombreJob) → 'en_curso' | 'completado' | 'fallido' | null,
 *   limpiar(id) → borra lo que el proveedor guarde del trabajo (no es crítico).
 */
export function crearProveedorAws({ transcribe, bucket, idioma = 'es-US', vocabulario = 'dictasalud-medico' }) {
  return {
    nombre: 'aws',
    modo: 'evento',
    externo: false,

    async iniciar({ id, profesional, claveAudio, contentType }) {
      const nombre = nombreJob(id);
      const resultado = claveResultado(profesional, id);
      try {
        await transcribe.send(
          new StartTranscriptionJobCommand({
            TranscriptionJobName: nombre,
            LanguageCode: idioma,
            MediaFormat: TIPOS_AUDIO[contentType].formato,
            Media: { MediaFileUri: `s3://${bucket}/${claveAudio}` },
            OutputBucketName: bucket,
            OutputKey: resultado,
            ...(vocabulario ? { Settings: { VocabularyName: vocabulario } } : {}),
          }),
        );
      } catch (err) {
        // Reintento de un trabajo que ya se había iniciado: se considera iniciado.
        if (err?.name !== 'ConflictException') throw err;
      }
      return { nombreJob: nombre, claveResultado: resultado };
    },

    async estado(nombre) {
      try {
        const r = await transcribe.send(new GetTranscriptionJobCommand({ TranscriptionJobName: nombre }));
        const s = r.TranscriptionJob?.TranscriptionJobStatus;
        if (s === 'QUEUED' || s === 'IN_PROGRESS') return 'en_curso';
        if (s === 'COMPLETED') return 'completado';
        return 'fallido';
      } catch (err) {
        if (err?.name === 'BadRequestException' || err?.name === 'NotFoundException') return null;
        throw err;
      }
    },

    /** Borra los metadatos del trabajo en Transcribe (guardan la ruta del audio). */
    async limpiar(id) {
      try {
        await transcribe.send(new DeleteTranscriptionJobCommand({ TranscriptionJobName: nombreJob(id) }));
      } catch (err) {
        if (err?.name !== 'NotFoundException' && err?.name !== 'BadRequestException') {
          console.error('No se pudo borrar el trabajo de Transcribe:', err?.name);
        }
      }
    },
  };
}
