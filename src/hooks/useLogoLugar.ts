import { useEffect, useState } from 'react'
import type { Lugar } from '../components/LugarTrabajo'
import { logoDeLugar, type LogoLugar } from '../utils/logo'

/**
 * Logo para los informes del lugar: el que subió el usuario o, si no hay, el de
 * su red de salud (o un emblema). undefined mientras se carga. Cambia `revision`
 * para volver a leerlo.
 */
export function useLogoLugar(idUsuario: string, lugar: Lugar | null, revision = 0): LogoLugar | null | undefined {
  const [estado, setEstado] = useState<{ lugar: Lugar | null; revision: number; logo: LogoLugar | null }>()

  useEffect(() => {
    if (!lugar) return
    let activo = true
    logoDeLugar(idUsuario, lugar).then((logo) => {
      if (activo) setEstado({ lugar, revision, logo })
    })
    return () => {
      activo = false
    }
  }, [idUsuario, lugar, revision])

  if (!lugar) return null
  // Mientras llega el del lugar o revisión actual, se muestra como cargando.
  if (!estado || estado.lugar !== lugar || estado.revision !== revision) return undefined
  return estado.logo
}
