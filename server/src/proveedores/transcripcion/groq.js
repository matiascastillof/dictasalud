import { GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ErrorProveedor, errorDeRed, errorDesdeRespuesta } from '../errores.js';

export const URL_GROQ_STT = 'https://api.groq.com/openai/v1/audio/transcriptions';
const MAX_CARACTERES = 1_000_000;
const MAX_SEGUNDOS = 4 * 3600;

/**
 * Groq Whisper (large v3 por defecto). Modo "worker": /iniciar solo deja la fila en cola y
 * src/tareas/transcriptor.js llama a Groq fuera de la petición HTTP. La Lambda no puede hacerlo
 * porque corre en una VPC sin salida a internet.
 *
 * El audio no pasa por el EC2: Groq lo descarga con una URL de lectura firmada de 5 minutos
 * (parámetro "url"), lo que además evita el límite de 25 MB de los archivos adjuntos.
 * El audio sale de AWS hacia Groq (EE. UU.): externo = true.
 *
 * - obtenerClave: función async que devuelve la API key (de Secrets Manager; nunca en archivos).
 * - firmarLectura(clave): opcional, para pruebas. Por defecto firma un GetObject con el rol del EC2.
 */
export function crearProveedorGroq({
  s3,
  bucket,
  obtenerClave,
  modelo = 'whisper-large-v3',
  prompt,
  idioma = 'es',
  fetch: fetchFn = globalThis.fetch,
  firmarLectura,
  timeoutMs = 120_000,
}) {
  const firmar =
    firmarLectura ?? ((Key) => getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key }), { expiresIn: 300 }));

  return {
    nombre: 'groq',
    modo: 'worker',
    externo: true,

    // Nada que hacer en AWS: el worker toma la fila (estado procesando, proveedor groq).
    async iniciar() {
      return { nombreJob: null, claveResultado: null };
    },

    async transcribir({ claveAudio }) {
      const url = await firmar(claveAudio);
      const form = new FormData();
      form.append('model', modelo);
      form.append('url', url);
      form.append('language', idioma);
      form.append('temperature', '0');
      form.append('response_format', 'verbose_json');
      if (prompt) form.append('prompt', prompt);

      let res;
      try {
        res = await fetchFn(URL_GROQ_STT, {
          method: 'POST',
          headers: { Authorization: `Bearer ${await obtenerClave()}` },
          body: form,
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        throw errorDeRed(err, 'groq');
      }
      if (!res.ok) throw errorDesdeRespuesta(res, 'groq');

      let datos;
      try {
        datos = await res.json();
      } catch {
        throw new ErrorProveedor('groq_respuesta_invalida');
      }
      const texto = datos?.text;
      if (typeof texto !== 'string' || texto.length > MAX_CARACTERES) throw new ErrorProveedor('groq_respuesta_invalida');
      const d = Number(datos?.duration);
      const duracion = Number.isFinite(d) && d >= 0 && d < MAX_SEGUNDOS ? Math.round(d * 100) / 100 : null;
      return { texto: texto.trim(), duracion };
    },

    // El worker controla el avance de estas filas; no hay trabajo remoto que consultar.
    async estado() {
      return null;
    },

    // Con Zero Data Retention activo, Groq no guarda el audio ni el texto.
    async limpiar() {},
  };
}
