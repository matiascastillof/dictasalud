import { fetchAuthSession } from 'aws-amplify/auth'
import { authConfigurado } from '../lib/amplify'

/**
 * Cliente de la API de Dictasalud (servidor en AWS). En producción Nginx atiende
 * /api en el mismo dominio; en desarrollo Vite lo redirige (ver vite.config.js).
 */
const BASE = (import.meta.env.VITE_API_URL?.trim() || '/api').replace(/\/+$/, '')

export class ErrorApi extends Error {
  status: number
  codigo?: string
  constructor(status: number, mensaje: string, codigo?: string) {
    super(mensaje)
    this.name = 'ErrorApi'
    this.status = status
    this.codigo = codigo
  }
}

/** Token de identidad de Cognito para autenticar las llamadas, o null si no hay sesión. */
async function token(): Promise<string | null> {
  if (!authConfigurado) return null
  try {
    return (await fetchAuthSession()).tokens?.idToken?.toString() ?? null
  } catch {
    return null
  }
}

type Opciones = Omit<RequestInit, 'body'> & {
  /** Cuerpo que se envía como JSON. */
  json?: unknown
  /** Cuerpo binario (por ejemplo, una imagen). */
  cuerpo?: Blob
  /** true para llamadas públicas, que no necesitan sesión. */
  publica?: boolean
}

async function llamar(ruta: string, { json, cuerpo, publica, headers, ...resto }: Opciones = {}): Promise<Response> {
  const h = new Headers(headers)
  if (json !== undefined) h.set('Content-Type', 'application/json')
  if (cuerpo) h.set('Content-Type', cuerpo.type || 'application/octet-stream')
  if (!publica) {
    const t = await token()
    if (!t) throw new ErrorApi(401, 'Tu sesión expiró. Vuelve a iniciar sesión.', 'sin_sesion')
    h.set('Authorization', `Bearer ${t}`)
  }

  let respuesta: Response
  try {
    respuesta = await fetch(`${BASE}${ruta}`, {
      ...resto,
      headers: h,
      body: json !== undefined ? JSON.stringify(json) : cuerpo,
    })
  } catch {
    throw new ErrorApi(0, 'No pudimos conectar con el servidor. Revisa tu conexión.', 'red')
  }

  if (!respuesta.ok) {
    const datos = (await respuesta.json().catch(() => null)) as { mensaje?: string; codigo?: string } | null
    throw new ErrorApi(
      respuesta.status,
      datos?.mensaje ?? 'Ocurrió un error en el servidor. Inténtalo nuevamente.',
      datos?.codigo,
    )
  }
  return respuesta
}

/** Llama a la API y devuelve la respuesta en JSON (undefined si no trae contenido). */
export async function api<T>(ruta: string, opciones?: Opciones): Promise<T> {
  const respuesta = await llamar(ruta, opciones)
  if (respuesta.status === 204) return undefined as T
  return (await respuesta.json()) as T
}

/** Llama a la API y devuelve el contenido como archivo (por ejemplo, una imagen). */
export async function apiArchivo(ruta: string, opciones?: Opciones): Promise<Blob> {
  const respuesta = await llamar(ruta, opciones)
  return respuesta.blob()
}
