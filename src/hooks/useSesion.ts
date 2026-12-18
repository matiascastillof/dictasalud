import { useEffect, useState } from 'react'
import { fetchAuthSession, signInWithRedirect } from 'aws-amplify/auth'
import { Hub } from 'aws-amplify/utils'
import { authConfigurado } from '../lib/amplify'

/** Usuario con sesión iniciada en Cognito. */
export type Usuario = {
  /** Identificador único en Cognito ("sub"). Es también el id del profesional en la base. */
  id: string
  email: string
  /** Nombre y apellidos que entrega Google, si entró con Google. */
  nombre?: string
  apellidos?: string
}

/** Marca que ya se reintentó una vez la entrada con Google en esta pestaña. */
const CLAVE_REINTENTO = 'dictamed-reintento-google'

/**
 * La primera vez que alguien con cuenta de correo entra con Google, Cognito vincula
 * las dos identidades y a veces rechaza ese intento ("Already found an entry for
 * username"). La cuenta ya quedó vinculada: se reintenta una sola vez.
 */
function reintentarGoogleSiVinculo(error: unknown): boolean {
  const mensaje = error instanceof Error ? error.message : String(error ?? '')
  if (!/already found an entry for username/i.test(decodeURIComponent(mensaje.replace(/\+/g, ' ')))) {
    return false
  }
  try {
    if (sessionStorage.getItem(CLAVE_REINTENTO)) return false
    sessionStorage.setItem(CLAVE_REINTENTO, '1')
  } catch {
    return false
  }
  void signInWithRedirect({ provider: 'Google' }).catch((err) => console.error('Cognito (Google):', err))
  return true
}

const texto = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined)

/** Lee el usuario de la sesión actual, o null si no hay sesión. */
export async function leerUsuario(): Promise<Usuario | null> {
  if (!authConfigurado) return null
  try {
    const { tokens } = await fetchAuthSession()
    const datos = tokens?.idToken?.payload
    const id = texto(datos?.sub)
    if (!datos || !id) return null
    return {
      id,
      email: (texto(datos.email) ?? '').toLowerCase(),
      nombre: texto(datos.given_name),
      apellidos: texto(datos.family_name),
    }
  } catch {
    return null
  }
}

const mismo = (a: Usuario | null, b: Usuario | null) =>
  a === b || (a !== null && b !== null && a.id === b.id && a.email === b.email)

/** Sesión actual de Cognito, actualizada al iniciar o cerrar sesión. */
export function useSesion() {
  const [usuario, setUsuario] = useState<Usuario | null>(null)
  const [cargando, setCargando] = useState(authConfigurado)

  useEffect(() => {
    if (!authConfigurado) return
    let activo = true
    const actualizar = () =>
      leerUsuario().then((nuevo) => {
        if (!activo) return
        // Conserva el mismo objeto si no cambió, para no disparar efectos de más.
        setUsuario((previo) => (mismo(previo, nuevo) ? previo : nuevo))
        setCargando(false)
      })

    void actualizar()
    const dejarDeEscuchar = Hub.listen('auth', ({ payload }) => {
      switch (payload.event) {
        case 'signedIn':
        case 'signedOut':
        case 'tokenRefresh':
        case 'tokenRefresh_failure':
          void actualizar()
          break
        case 'signInWithRedirect_failure':
          if (reintentarGoogleSiVinculo(payload.data?.error)) return
          void actualizar()
          break
        case 'signInWithRedirect':
          try {
            sessionStorage.removeItem(CLAVE_REINTENTO)
          } catch {
            // Sin almacenamiento disponible.
          }
          void actualizar()
      }
    })
    return () => {
      activo = false
      dejarDeEscuchar()
    }
  }, [])

  return { usuario, cargando }
}
