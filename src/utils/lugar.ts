import type { Lugar } from '../components/LugarTrabajo'

// Antes el lugar se guardaba solo en este navegador, una clave por usuario. Ahora se guarda
// en la cuenta: esto solo se usa para pasar a la cuenta el lugar que quedó recordado aquí.
const claveLugar = (idUsuario: string) => `dictamed-lugar-trabajo:${idUsuario}`

const CATEGORIAS_CENTRO = ['aps', 'urgencia', 'hospital', 'privado', 'especialidad', 'otro']

const esTexto = (v: unknown): v is string => typeof v === 'string'

/** Comprueba que lo guardado en localStorage tenga la forma de un Lugar. */
export function esLugar(v: unknown): v is Lugar {
  if (typeof v !== 'object' || v === null) return false
  const l = v as Record<string, unknown>
  if (!esTexto(l.region)) return false
  if (l.tipo === 'particular') return esTexto(l.nombre)
  if (l.tipo !== 'centro' || typeof l.centro !== 'object' || l.centro === null) return false
  const c = l.centro as Record<string, unknown>
  return (
    esTexto(c.id) &&
    esTexto(c.nombre) &&
    esTexto(c.comuna) &&
    esTexto(c.tipo) &&
    esTexto(c.categoria) &&
    CATEGORIAS_CENTRO.includes(c.categoria) &&
    (c.sistema === 'publico' || c.sistema === 'privado') &&
    (c.direccion === undefined || esTexto(c.direccion))
  )
}

/** Lugar que quedó recordado en este navegador (versión anterior), o null. */
export function leerLugarAntiguo(idUsuario: string): Lugar | null {
  try {
    const guardado = localStorage.getItem(claveLugar(idUsuario))
    if (!guardado) return null
    const dato: unknown = JSON.parse(guardado)
    return esLugar(dato) ? dato : null
  } catch {
    return null
  }
}

export function borrarLugarAntiguo(idUsuario: string) {
  try {
    localStorage.removeItem(claveLugar(idUsuario))
  } catch {
    // Sin almacenamiento disponible: no hay nada que borrar.
  }
}

/** Nombre corto del lugar para mostrar en el menú. */
export function nombreLugar(lugar: Lugar): string {
  return lugar.tipo === 'centro' ? lugar.centro.nombre : lugar.nombre
}

/** Detalle del lugar: tipo y comuna del centro, o región de la consulta particular. */
export function detalleLugar(lugar: Lugar): string {
  return lugar.tipo === 'centro' ? `${lugar.centro.tipo} · ${lugar.centro.comuna}` : `Consulta particular · ${lugar.region}`
}
