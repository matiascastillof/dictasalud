import fs from 'node:fs';

/**
 * Arma el "prompt" de Whisper desde el mismo vocabulario que usa Amazon Transcribe
 * (infra/transcribe/vocabulario-medico.tsv), para que los dos motores reciban las mismas pistas.
 *
 * Whisper acepta como máximo 224 tokens de prompt. En español, eso son unos 550 caracteres:
 * se corta en MAX_CARACTERES para no pasarse. El prompt es obligatorio con Groq: en las
 * pruebas, sin él Whisper large v3 descartó los primeros 30 s del audio.
 */
export const ARCHIVO_POR_DEFECTO = new URL('../../../../infra/transcribe/vocabulario-medico.tsv', import.meta.url);
export const MAX_CARACTERES = 480;

const INICIO = 'Dictado clínico en español de Chile, con dosis en mg, mEq/L, mg/dL y pg/mL.';

/** Lee los términos del TSV de Transcribe (Phrase, IPA, SoundsLike, DisplayAs). */
export function leerTerminos(contenido) {
  const filas = contenido.split(/\r?\n/).slice(1).filter((l) => l.trim());
  const terminos = filas.map((linea) => {
    const [frase = '', , , mostrar = ''] = linea.split('\t');
    return (mostrar.trim() || frase.trim().replaceAll('-', ' ')).trim();
  });
  // Primero los fármacos (sin forma de mostrar, van en minúscula), que son los que más se confunden.
  const farmacos = terminos.filter((t) => t && t === t.toLowerCase());
  const otros = terminos.filter((t) => t && t !== t.toLowerCase());
  return [...new Set([...farmacos, ...otros])];
}

export function armarPrompt(terminos, max = MAX_CARACTERES) {
  let prompt = `${INICIO} Términos:`;
  for (const t of terminos) {
    const siguiente = `${prompt} ${t},`;
    if (siguiente.length > max - 1) break;
    prompt = siguiente;
  }
  return prompt.replace(/,$/, '.').replace(/ Términos:$/, '');
}

/** Prompt listo para usar. Si el archivo no está, usa solo la frase de inicio (y lo avisa). */
export function promptDesdeArchivo(archivo = ARCHIVO_POR_DEFECTO) {
  try {
    return armarPrompt(leerTerminos(fs.readFileSync(archivo, 'utf8')));
  } catch (err) {
    console.error(JSON.stringify({ evento: 'vocabulario_no_disponible', tipo: err?.code ?? err?.name }));
    return INICIO;
  }
}
