/** Tipos de audio aceptados: extensión de la clave en S3 y formato que entiende Transcribe. */
export const TIPOS_AUDIO = {
  'audio/mpeg': { ext: 'mp3', formato: 'mp3' },
  'audio/mp4': { ext: 'm4a', formato: 'm4a' },
  'audio/wav': { ext: 'wav', formato: 'wav' },
  'audio/webm': { ext: 'webm', formato: 'webm' },
  'audio/ogg': { ext: 'ogg', formato: 'ogg' },
  'audio/flac': { ext: 'flac', formato: 'flac' },
};

const ascii = (buf, desde, hasta) => buf.toString('ascii', desde, hasta);

/** Revisa los primeros bytes del archivo para confirmar que es el audio declarado. */
export function esAudio(buf, tipo) {
  if (!Buffer.isBuffer(buf) || buf.length < 4) return false;
  switch (tipo) {
    case 'audio/mpeg':
      return ascii(buf, 0, 3) === 'ID3' || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
    case 'audio/wav':
      return buf.length >= 12 && ascii(buf, 0, 4) === 'RIFF' && ascii(buf, 8, 12) === 'WAVE';
    case 'audio/mp4':
      return buf.length >= 8 && ascii(buf, 4, 8) === 'ftyp';
    case 'audio/ogg':
      return ascii(buf, 0, 4) === 'OggS';
    case 'audio/flac':
      return ascii(buf, 0, 4) === 'fLaC';
    case 'audio/webm':
      return buf.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
    default:
      return false;
  }
}

export const claveAudio = (profesionalId, id, tipo) => `audios/${profesionalId}/${id}.${TIPOS_AUDIO[tipo].ext}`;
export const claveResultado = (profesionalId, id) => `transcripciones/${profesionalId}/${id}.json`;
export const nombreJob = (id) => `dictasalud-${id}`;
