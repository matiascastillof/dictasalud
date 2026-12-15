import { useOutletContext } from 'react-router-dom'
import type { Perfil } from '../services/profesionales'
import type { Usuario } from './useSesion'
import type { Lugar } from '../components/LugarTrabajo'
import type { LugarGuardado } from '../services/lugares'

export type ContextoPrivado = {
  usuario: Usuario
  perfil: Perfil
  /** Lugares de trabajo guardados en la cuenta (null mientras se cargan). */
  lugares: LugarGuardado[] | null
  /** Lugar de trabajo actual, guardado en la cuenta. */
  lugar: Lugar | null
  /** Error al cargar o cambiar los lugares, para mostrarlo en la página. */
  errorLugares: string | null
  /** Cada acción devuelve true si se guardó. */
  agregarLugar: (lugar: Lugar) => Promise<boolean>
  elegirLugar: (id: string) => Promise<boolean>
  quitarLugar: (id: string) => Promise<boolean>
}

/** Datos del usuario para las páginas dentro del área privada (/app). */
export function useAreaPrivada() {
  return useOutletContext<ContextoPrivado>()
}
