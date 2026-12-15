import type { Lugar } from '../components/LugarTrabajo'
import { normalizar } from '../data/centros'
import { esLugar } from '../utils/lugar'
import { api, ErrorApi } from './api'

/** Lugar de trabajo guardado del profesional. */
export type LugarGuardado = { id: string; lugar: Lugar; actual: boolean }

export const MAX_LUGARES = 10

/** Mismo criterio que la API para no guardar dos veces el mismo lugar. */
const claveLugar = (l: Lugar) =>
  l.tipo === 'centro' ? `centro:${l.centro.id}` : `particular:${normalizar(l.nombre).replace(/\s+/g, ' ').trim()}`

/* ------------------------------------------------------------ Respaldo local */
// Mientras la API publicada no tenga las rutas de lugares, se guardan en este navegador.
// No se borran al cerrar sesión, y pasan a la cuenta cuando la API esté disponible.

const claveLocal = (idUsuario: string) => `dictasalud-lugares:${idUsuario}`

function leerLocal(idUsuario: string): LugarGuardado[] {
  try {
    const dato: unknown = JSON.parse(localStorage.getItem(claveLocal(idUsuario)) ?? '[]')
    if (!Array.isArray(dato)) return []
    return dato.filter(
      (l): l is LugarGuardado =>
        typeof l === 'object' && l !== null && typeof l.id === 'string' && typeof l.actual === 'boolean' && esLugar(l.lugar),
    )
  } catch {
    return []
  }
}

function guardarLocal(idUsuario: string, lista: LugarGuardado[]): LugarGuardado[] {
  try {
    if (lista.length) localStorage.setItem(claveLocal(idUsuario), JSON.stringify(lista))
    else localStorage.removeItem(claveLocal(idUsuario))
  } catch {
    // Sin almacenamiento disponible: el cambio dura hasta recargar la página.
  }
  return lista
}

const marcar = (lista: LugarGuardado[], id: string) => lista.map((l) => ({ ...l, actual: l.id === id }))

function agregarLocal(idUsuario: string, lugar: Lugar): LugarGuardado[] {
  const lista = leerLocal(idUsuario)
  const existente = lista.find((l) => claveLugar(l.lugar) === claveLugar(lugar))
  if (existente) return guardarLocal(idUsuario, marcar(lista, existente.id))
  if (lista.length >= MAX_LUGARES) {
    throw new ErrorApi(409, `Puedes guardar hasta ${MAX_LUGARES} lugares de trabajo. Quita uno para agregar otro.`)
  }
  const id = crypto.randomUUID()
  return guardarLocal(idUsuario, marcar([...lista, { id, lugar, actual: false }], id))
}

function elegirLocal(idUsuario: string, id: string): LugarGuardado[] {
  return guardarLocal(idUsuario, marcar(leerLocal(idUsuario), id))
}

function quitarLocal(idUsuario: string, id: string): LugarGuardado[] {
  const lista = leerLocal(idUsuario)
  const quitado = lista.find((l) => l.id === id)
  const resto = lista.filter((l) => l.id !== id)
  // Si era el actual, pasa a ser actual el agregado más recientemente.
  if (quitado?.actual && resto.length) return guardarLocal(idUsuario, marcar(resto, resto[resto.length - 1].id))
  return guardarLocal(idUsuario, resto)
}

/** Pasa a la lista local el único lugar que guardaban versiones anteriores, si no hay otros. */
export function traerLugarAntiguo(idUsuario: string, lugar: Lugar) {
  if (!leerLocal(idUsuario).length) agregarLocal(idUsuario, lugar)
}

/* ---------------------------------------------------------------- Servicio */

/** La API publicada todavía no tiene las rutas de lugares. */
const faltaRuta = (err: unknown) => err instanceof ErrorApi && err.status === 404 && err.codigo === 'no_encontrada'

/**
 * Lugares de trabajo del profesional: en su cuenta (API) o, si la API aún no
 * tiene esta función, en este navegador. Cada acción devuelve la lista completa.
 */
export function servicioLugares(idUsuario: string) {
  let local = false

  async function conRespaldo(remoto: () => Promise<LugarGuardado[]>, enLocal: () => LugarGuardado[]) {
    if (!local) {
      try {
        return await remoto()
      } catch (err) {
        if (!faltaRuta(err)) throw err
        local = true
      }
    }
    return enLocal()
  }

  /** Sube a la cuenta los lugares guardados en este navegador, dejando el mismo como actual. */
  async function subirLocales(lista: LugarGuardado[]): Promise<LugarGuardado[]> {
    const locales = leerLocal(idUsuario)
    if (lista.length || !locales.length) return lista
    const actual = locales.find((l) => l.actual) ?? locales[locales.length - 1]
    for (const l of [...locales.filter((x) => x !== actual), actual]) {
      lista = await api<LugarGuardado[]>('/lugares', { method: 'POST', json: { lugar: l.lugar } })
    }
    guardarLocal(idUsuario, [])
    return lista
  }

  return {
    listar: () =>
      conRespaldo(
        async () => subirLocales(await api<LugarGuardado[]>('/lugares')),
        () => leerLocal(idUsuario),
      ),
    agregar: (lugar: Lugar) =>
      conRespaldo(
        () => api<LugarGuardado[]>('/lugares', { method: 'POST', json: { lugar } }),
        () => agregarLocal(idUsuario, lugar),
      ),
    elegir: (id: string) =>
      conRespaldo(
        () => api<LugarGuardado[]>(`/lugares/${encodeURIComponent(id)}/actual`, { method: 'PUT' }),
        () => elegirLocal(idUsuario, id),
      ),
    quitar: (id: string) =>
      conRespaldo(
        () => api<LugarGuardado[]>(`/lugares/${encodeURIComponent(id)}`, { method: 'DELETE' }),
        () => quitarLocal(idUsuario, id),
      ),
  }
}

export type ServicioLugares = ReturnType<typeof servicioLugares>
