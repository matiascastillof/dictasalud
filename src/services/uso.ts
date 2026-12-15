import { api, ErrorApi } from './api'

// Minutos de transcripción del profesional. La API los cuenta según su plan:
// los paquetes de horas en total y el plan mensual desde el inicio de cada mes.

export type ResumenUso = {
  plan: string
  periodo: 'total' | 'mes'
  segundosUsados: number
  /** null = sin límite */
  segundosIncluidos: number | null
  /** null = sin límite */
  segundosRestantes: number | null
}

export class ErrorUso extends Error {
  sinMinutos: boolean
  constructor(mensaje: string, sinMinutos = false) {
    super(mensaje)
    this.name = 'ErrorUso'
    this.sinMinutos = sinMinutos
  }
}

/** Minutos usados y disponibles, o null si no se pudieron consultar. */
export async function obtenerUso(): Promise<ResumenUso | null> {
  try {
    return await api<ResumenUso>('/uso')
  } catch (err) {
    console.error('API (uso):', err)
    return null
  }
}

/** Descuenta la duración de una transcripción y devuelve el resumen actualizado. */
export async function registrarUso(segundos: number): Promise<ResumenUso> {
  try {
    return await api<ResumenUso>('/uso', { method: 'POST', json: { segundos: Math.max(1, Math.round(segundos)) } })
  } catch (err) {
    console.error('API (registrar uso):', err)
    if (err instanceof ErrorApi && err.status === 402) {
      throw new ErrorUso('Se acabaron los minutos de tu plan. No pudimos realizar la transcripción.', true)
    }
    if (err instanceof ErrorApi && (err.status === 0 || err.status === 401)) throw new ErrorUso(err.message)
    throw new ErrorUso('No pudimos realizar la transcripción. Revisa tu conexión e inténtalo de nuevo.')
  }
}

/** Minutos para mostrar: los usados se redondean hacia arriba y los restantes hacia abajo. */
export const minutosUsados = (s: number) => Math.ceil(s / 60)
export const minutosRestantes = (s: number) => Math.floor(s / 60)
