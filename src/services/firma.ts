import { api, apiArchivo, ErrorApi } from './api'

// Las firmas se guardan en un bucket privado de Amazon S3, una por profesional.
// La API identifica al profesional por su sesión, así que el id no viaja en la URL.

export const MAX_FIRMA_MB = 2

export class ErrorFirma extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'ErrorFirma'
  }
}

function mensajeError(err: unknown, porDefecto: string): string {
  if (err instanceof ErrorApi && (err.status === 0 || err.status === 401 || err.status === 413 || err.status === 415)) {
    return err.message
  }
  return porDefecto
}

/** Descarga la imagen de la firma guardada, o null si no tiene. */
export async function descargarFirma(_idUsuario?: string): Promise<Blob | null> {
  try {
    return await apiArchivo('/firma', { cache: 'no-store' })
  } catch (err) {
    // 404 es lo normal si todavía no ha guardado una firma.
    if (!(err instanceof ErrorApi && err.status === 404)) console.error('API (firma):', err)
    return null
  }
}

/** Devuelve la firma guardada como URL local para mostrarla, o null si no tiene. */
export async function obtenerFirma(idUsuario?: string): Promise<string | null> {
  const data = await descargarFirma(idUsuario)
  return data && URL.createObjectURL(data)
}

export async function guardarFirma(_idUsuario: string, imagen: Blob): Promise<void> {
  if (imagen.size > MAX_FIRMA_MB * 1024 * 1024) {
    throw new ErrorFirma(`La imagen supera los ${MAX_FIRMA_MB} MB.`)
  }
  try {
    await api('/firma', { method: 'PUT', cuerpo: imagen.type ? imagen : new Blob([imagen], { type: 'image/png' }) })
  } catch (err) {
    console.error('API (guardar firma):', err)
    throw new ErrorFirma(mensajeError(err, 'No pudimos guardar tu firma. Inténtalo nuevamente.'))
  }
}

export async function eliminarFirma(_idUsuario?: string): Promise<void> {
  try {
    await api('/firma', { method: 'DELETE' })
  } catch (err) {
    console.error('API (eliminar firma):', err)
    throw new ErrorFirma(mensajeError(err, 'No pudimos eliminar tu firma. Inténtalo nuevamente.'))
  }
}
