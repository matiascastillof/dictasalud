import { useEffect, useState } from 'react'
import type { Lugar } from '../components/LugarTrabajo'
import type { Perfil } from '../services/profesionales'
import { descargarFirma } from '../services/firma'
import { aPng, type ImagenPng } from '../utils/imagen'
import type { LogoLugar } from '../utils/logo'
import { useLogoLugar } from './useLogoLugar'
import { FIRMAS_HABILITADAS } from '../config'

export type RecursosInforme = {
  /** undefined mientras se carga. */
  logoLugar: LogoLugar | null | undefined
  /** Firma del cirujano; undefined mientras se carga, null si no tiene. */
  firma: ImagenPng | null | undefined
  esCirujano: boolean
  cargando: boolean
}

/**
 * Logo del lugar y firma del cirujano para el informe. Si el usuario los agrega
 * en otra pestaña, se vuelven a leer al volver a esta.
 */
export function useRecursosInforme(perfil: Perfil, lugar: Lugar | null): RecursosInforme {
  const esCirujano = FIRMAS_HABILITADAS && perfil.profesion === 'medico'
  const [firma, setFirma] = useState<ImagenPng | null | undefined>(undefined)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    const revisar = () => setRevision((n) => n + 1)
    window.addEventListener('focus', revisar)
    window.addEventListener('storage', revisar)
    return () => {
      window.removeEventListener('focus', revisar)
      window.removeEventListener('storage', revisar)
    }
  }, [])

  // Carga la firma, y la vuelve a buscar mientras no la tenga.
  const tieneFirma = Boolean(firma)
  useEffect(() => {
    if (!esCirujano || tieneFirma) return
    let activo = true
    descargarFirma(perfil.id)
      .then((blob) => (blob ? aPng(blob, 800) : null))
      .catch(() => null)
      .then((img) => {
        if (activo) setFirma(img)
      })
    return () => {
      activo = false
    }
  }, [esCirujano, tieneFirma, perfil.id, revision])

  const logoLugar = useLogoLugar(perfil.id, lugar, revision)
  return {
    logoLugar,
    firma,
    esCirujano,
    cargando: logoLugar === undefined || (esCirujano && firma === undefined),
  }
}
