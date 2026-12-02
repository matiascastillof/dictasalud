import type { Lugar } from '../components/LugarTrabajo'
import { normalizar } from '../data/centros'
import { redDeLugar } from '../data/logos'
import { emblema, pngDesdeUrl, type ImagenPng } from './imagen'

// El logo se guarda en este navegador, uno por usuario y por lugar de trabajo.
const idLugar = (lugar: Lugar) =>
  lugar.tipo === 'centro' ? `centro:${lugar.centro.id}` : `particular:${normalizar(lugar.nombre)}`
const claveLogo = (idUsuario: string, lugar: Lugar) => `dictamed-logo:${idUsuario}:${idLugar(lugar)}`

function esImagen(v: unknown): v is ImagenPng {
  if (typeof v !== 'object' || v === null) return false
  const i = v as Record<string, unknown>
  return (
    typeof i.dataUrl === 'string' &&
    i.dataUrl.startsWith('data:image/png;base64,') &&
    typeof i.ancho === 'number' &&
    typeof i.alto === 'number'
  )
}

export function leerLogo(idUsuario: string, lugar: Lugar): ImagenPng | null {
  try {
    const guardado = localStorage.getItem(claveLogo(idUsuario, lugar))
    if (!guardado) return null
    const dato: unknown = JSON.parse(guardado)
    return esImagen(dato) ? dato : null
  } catch {
    return null
  }
}

/** Devuelve false si el navegador no tiene espacio para guardarlo. */
export function guardarLogo(idUsuario: string, lugar: Lugar, logo: ImagenPng | null): boolean {
  try {
    if (logo) localStorage.setItem(claveLogo(idUsuario, lugar), JSON.stringify(logo))
    else localStorage.removeItem(claveLogo(idUsuario, lugar))
    return true
  } catch {
    return false
  }
}

export type LogoLugar = {
  imagen: ImagenPng
  /** 'propio': lo subió el usuario. 'red': logo de la red. 'emblema': iniciales generadas. */
  origen: 'propio' | 'red' | 'emblema'
  /** Nombre de la red, si el logo es de una. */
  red?: string
}

const cacheAutomatico = new Map<string, Promise<LogoLugar>>()

/** Logo que corresponde al lugar sin que el usuario haga nada: el de su red o un emblema. */
export function logoAutomatico(lugar: Lugar): Promise<LogoLugar> {
  const clave = idLugar(lugar)
  let promesa = cacheAutomatico.get(clave)
  if (!promesa) {
    const nombre = lugar.tipo === 'centro' ? lugar.centro.nombre : lugar.nombre
    const red = redDeLugar(lugar)
    promesa = (
      red
        ? pngDesdeUrl(`${import.meta.env.BASE_URL}logos/${red.archivo}`, 600).then(
            (imagen): LogoLugar => ({ imagen, origen: 'red', red: red.nombre }),
          )
        : Promise.reject(new Error('Sin red'))
    ).catch((): LogoLugar => ({ imagen: emblema(nombre), origen: 'emblema' }))
    cacheAutomatico.set(clave, promesa)
  }
  return promesa
}

/** El logo subido por el usuario tiene prioridad; si no hay, el automático. */
export async function logoDeLugar(idUsuario: string, lugar: Lugar): Promise<LogoLugar> {
  const propio = leerLogo(idUsuario, lugar)
  return propio ? { imagen: propio, origen: 'propio' } : logoAutomatico(lugar)
}
