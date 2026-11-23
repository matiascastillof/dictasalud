import { useOutletContext } from 'react-router-dom'
import type { User } from '@supabase/supabase-js'
import type { Perfil } from '../services/profesionales'
import type { Lugar } from '../components/LugarTrabajo'

export type ContextoPrivado = {
  usuario: User
  perfil: Perfil
  /** Lugar de trabajo actual (se recuerda en este navegador). */
  lugar: Lugar | null
  elegirLugar: (lugar: Lugar | null) => void
}

/** Datos del usuario para las páginas dentro del área privada (/app). */
export function useAreaPrivada() {
  return useOutletContext<ContextoPrivado>()
}
