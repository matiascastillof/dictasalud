import { api, ErrorApi } from './api'
import type { InformeIa } from './informeIa'

// Transcripción de audios con Amazon Transcribe. El audio se sube directo a un bucket
// privado de S3 con una subida firmada que entrega la API; nunca pasa por el servidor.

export const MAX_AUDIO_MB = 100

export type EstadoTranscripcion = 'pendiente_subida' | 'procesando' | 'completada' | 'fallida' | 'expirada'

export type Transcripcion = {
  id: string
  estado: EstadoTranscripcion
  creado_en: string
  iniciado_en: string | null
  finalizado_en: string | null
  duracion_seg: string | null
}

/** Informe ordenado que arma el servidor solo al terminar un audio subido (null = no aplica). */
export type EstadoInformeAudio = 'pendiente' | 'listo' | 'fallido' | 'omitido'

export type DetalleTranscripcion = Transcripcion & {
  texto: string | null
  error: string | null
  informe_estado?: EstadoInformeAudio | null
  informe?: InformeIa | null
}

type Creada = { id: string; estado: EstadoTranscripcion; subida: { url: string; campos: Record<string, string> } }

// El navegador nombra distinto algunos formatos: se lleva cada archivo al tipo que acepta la API.
const POR_EXTENSION: Record<string, string> = {
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  wav: 'audio/wav',
  webm: 'audio/webm',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg',
  flac: 'audio/flac',
}
const POR_TIPO: Record<string, string> = {
  'audio/mpeg': 'audio/mpeg',
  'audio/mp3': 'audio/mpeg',
  'audio/mp4': 'audio/mp4',
  'audio/x-m4a': 'audio/mp4',
  'audio/m4a': 'audio/mp4',
  'audio/wav': 'audio/wav',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/webm': 'audio/webm',
  'audio/ogg': 'audio/ogg',
  'audio/flac': 'audio/flac',
  'audio/x-flac': 'audio/flac',
}

/** Tipo de audio aceptado para el archivo, o null si no se admite. */
export function tipoAudio(archivo: Blob & { name?: string }): string | null {
  const tipo = archivo.type.split(';')[0].trim().toLowerCase()
  if (POR_TIPO[tipo]) return POR_TIPO[tipo]
  const ext = archivo.name?.split('.').pop()?.toLowerCase() ?? ''
  return POR_EXTENSION[ext] ?? null
}

export class ErrorTranscripcion extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'ErrorTranscripcion'
  }
}

function aMensaje(err: unknown, porDefecto: string): never {
  if (err instanceof ErrorTranscripcion) throw err
  if (err instanceof ErrorApi && err.status !== 500 && err.status !== 400) throw new ErrorTranscripcion(err.message)
  console.error('API (transcripciones):', err)
  throw new ErrorTranscripcion(porDefecto)
}

/** Sube el archivo con la subida firmada (POST multipart a S3), informando el avance de 0 a 1. */
function subirAS3(url: string, campos: Record<string, string>, archivo: Blob, tipo: string, avance?: (p: number) => void) {
  return new Promise<void>((resolver, rechazar) => {
    const datos = new FormData()
    for (const [k, v] of Object.entries(campos)) datos.append(k, v)
    // El archivo va al final y con el mismo tipo que se firmó.
    datos.append('file', archivo.type === tipo ? archivo : new Blob([archivo], { type: tipo }))
    const xhr = new XMLHttpRequest()
    xhr.open('POST', url)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) avance?.(e.loaded / e.total)
    }
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolver()
        : rechazar(new ErrorTranscripcion('No pudimos subir el audio. Inténtalo nuevamente.'))
    xhr.onerror = () => rechazar(new ErrorTranscripcion('Se cortó la conexión mientras subía el audio.'))
    xhr.send(datos)
  })
}

/** Crea la transcripción, sube el audio e inicia Transcribe. Devuelve el id. */
export async function transcribirArchivo(
  archivo: Blob & { name?: string },
  avance?: (p: number) => void,
  opciones: { informe?: boolean } = {},
): Promise<string> {
  const tipo = tipoAudio(archivo)
  if (!tipo) throw new ErrorTranscripcion('Formato no admitido. Usa MP3, M4A, WAV, WEBM, OGG o FLAC.')
  if (archivo.size > MAX_AUDIO_MB * 1024 * 1024) throw new ErrorTranscripcion(`El audio supera los ${MAX_AUDIO_MB} MB.`)
  if (!archivo.size) throw new ErrorTranscripcion('El archivo está vacío.')
  try {
    const creada = await api<Creada>('/transcripciones', {
      method: 'POST',
      // informe: false = sin informe ordenado automático (la consulta tiene su propio «Ordenar con IA»).
      json: { content_type: tipo, tamano_bytes: archivo.size, ...(opciones.informe === false ? { informe: false } : {}) },
    })
    await subirAS3(creada.subida.url, creada.subida.campos, archivo, tipo, avance)
    await api(`/transcripciones/${creada.id}/iniciar`, { method: 'POST' })
    return creada.id
  } catch (err) {
    aMensaje(err, 'No pudimos enviar el audio a transcribir. Inténtalo nuevamente.')
  }
}

export async function obtenerTranscripcion(id: string): Promise<DetalleTranscripcion> {
  try {
    return await api<DetalleTranscripcion>(`/transcripciones/${encodeURIComponent(id)}`, { cache: 'no-store' })
  } catch (err) {
    aMensaje(err, 'No pudimos revisar la transcripción.')
  }
}

export async function listarTranscripciones(cursor?: string | null): Promise<{ items: Transcripcion[]; siguiente: string | null }> {
  const q = new URLSearchParams({ limite: '20' })
  if (cursor) q.set('cursor', cursor)
  try {
    return await api(`/transcripciones?${q}`, { cache: 'no-store' })
  } catch (err) {
    aMensaje(err, 'No pudimos cargar tus transcripciones.')
  }
}

export async function borrarTranscripcion(id: string): Promise<void> {
  try {
    await api(`/transcripciones/${encodeURIComponent(id)}`, { method: 'DELETE' })
  } catch (err) {
    aMensaje(err, 'No pudimos borrar la transcripción.')
  }
}

/** Espera a que la transcripción termine, consultando cada pocos segundos. */
export async function esperarTranscripcion(id: string, senal: AbortSignal): Promise<DetalleTranscripcion> {
  let espera = 3000
  const limite = Date.now() + 45 * 60_000
  while (!senal.aborted && Date.now() < limite) {
    const t = await obtenerTranscripcion(id)
    if (t.estado !== 'procesando' && t.estado !== 'pendiente_subida') return t
    await new Promise((ok) => setTimeout(ok, espera))
    espera = Math.min(espera * 1.5, 15_000)
  }
  throw new ErrorTranscripcion(
    senal.aborted ? 'Cancelado.' : 'La transcripción está tardando más de lo normal. Revísala luego en Mis transcripciones.',
  )
}

export const ETIQUETAS_ESTADO: Record<EstadoTranscripcion, string> = {
  pendiente_subida: 'Subida pendiente',
  procesando: 'Transcribiendo…',
  completada: 'Lista',
  fallida: 'No se pudo transcribir',
  expirada: 'Subida incompleta',
}

/** Espera a que el servidor termine el informe ordenado de un audio (deja de esperar a los ~3 minutos). */
export async function esperarInforme(id: string, senal: AbortSignal): Promise<DetalleTranscripcion> {
  let espera = 3000
  const limite = Date.now() + 3 * 60_000
  let t = await obtenerTranscripcion(id)
  while (!senal.aborted && t.informe_estado === 'pendiente' && Date.now() < limite) {
    await new Promise((ok) => setTimeout(ok, espera))
    espera = Math.min(espera * 1.5, 10_000)
    t = await obtenerTranscripcion(id)
  }
  return t
}
