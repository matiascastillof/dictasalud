/** Validación del JSON de salida de Amazon Transcribe (se trata como dato no confiable). */
export const MAX_BYTES_JSON = 5 * 1024 * 1024;
export const MAX_CARACTERES = 1_000_000;

export class ResultadoInvalido extends Error {}

export function extraer(buf) {
  if (buf.length > MAX_BYTES_JSON) throw new ResultadoInvalido('tamano');
  let datos;
  try {
    datos = JSON.parse(buf.toString('utf8'));
  } catch {
    throw new ResultadoInvalido('json');
  }
  const transcritos = datos?.results?.transcripts;
  if (!Array.isArray(transcritos)) throw new ResultadoInvalido('estructura');
  const texto = transcritos.length ? transcritos[0]?.transcript : '';
  if (typeof texto !== 'string' || texto.length > MAX_CARACTERES) throw new ResultadoInvalido('texto');
  return { texto: texto.trim(), duracion: duracion(datos) };
}

function duracion(datos) {
  const items = Array.isArray(datos.results.items) ? datos.results.items : [];
  let max = null;
  for (const i of items) {
    const v = Number(i?.end_time);
    if (Number.isFinite(v) && v >= 0 && v < 1e8 && (max === null || v > max)) max = v;
  }
  return max;
}
