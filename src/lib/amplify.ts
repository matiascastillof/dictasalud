import { Amplify } from 'aws-amplify'
import { cognitoUserPoolsTokenProvider } from 'aws-amplify/auth/cognito'
import { sessionStorage as almacenamientoSesion } from 'aws-amplify/utils'
// Necesario para completar el regreso desde Google aunque la página de login se cargue de forma diferida.
import 'aws-amplify/auth/enable-oauth-listener'

/*
 * Configuración de Amazon Cognito (login, registro y recuperación de contraseña).
 * Los valores vienen de .env.local (ver .env.example). Ninguno es secreto.
 */
const userPoolId = import.meta.env.VITE_COGNITO_USER_POOL_ID?.trim()
const userPoolClientId = import.meta.env.VITE_COGNITO_CLIENT_ID?.trim()
// Dominio del inicio de sesión administrado de Cognito, sin https:// (solo para entrar con Google).
const dominio = import.meta.env.VITE_COGNITO_DOMAIN?.trim()
  .replace(/^https?:\/\//, '')
  .replace(/\/+$/, '')

export const authConfigurado = Boolean(userPoolId && userPoolClientId)
export const googleConfigurado = authConfigurado && Boolean(dominio)

/** Marca de cuándo se cerró la página por última vez (ver descartarSesionAbandonada). */
const CLAVE_SALIDA = 'dictamed-salida'
/** Más tiempo que esto fuera de la página ya no cuenta como recarga, sino como salida. */
const MARGEN_RECARGA_MS = 15_000
/** Prefijo con que Amplify guarda los tokens de Cognito. */
const PREFIJO_TOKENS = 'CognitoIdentityServiceProvider.'

/**
 * Los tokens se guardan en sessionStorage, que el navegador borra al cerrar la
 * pestaña: al volver a entrar hay que iniciar sesión de nuevo. Algunos navegadores
 * restauran sessionStorage al reabrir una pestaña cerrada; si la página estuvo
 * cerrada más que una simple recarga, se descarta la sesión guardada.
 */
function descartarSesionAbandonada() {
  try {
    // Sesiones de Supabase de versiones anteriores: ya no se usan.
    for (const almacen of [localStorage, sessionStorage]) {
      for (const k of Object.keys(almacen)) {
        if (k.startsWith('sb-') && k.includes('-auth-token')) almacen.removeItem(k)
      }
    }
    const salida = Number(sessionStorage.getItem(CLAVE_SALIDA))
    sessionStorage.removeItem(CLAVE_SALIDA)
    if (salida && Date.now() - salida > MARGEN_RECARGA_MS) {
      for (const k of Object.keys(sessionStorage)) {
        if (k.startsWith(PREFIJO_TOKENS)) sessionStorage.removeItem(k)
      }
    }
    window.addEventListener('pagehide', () => {
      try {
        sessionStorage.setItem(CLAVE_SALIDA, String(Date.now()))
      } catch {
        // Sin almacenamiento disponible.
      }
    })
  } catch {
    // Sin almacenamiento disponible: no hay sesión que descartar.
  }
}

descartarSesionAbandonada()

if (userPoolId && userPoolClientId) {
  const origen = window.location.origin
  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId,
        userPoolClientId,
        loginWith: {
          email: true,
          ...(dominio
            ? {
                oauth: {
                  domain: dominio,
                  scopes: ['openid', 'email', 'profile'],
                  // Deben estar en "URL de devolución de llamada" y "URL de cierre de sesión" del cliente de Cognito.
                  redirectSignIn: [`${origen}/login`],
                  redirectSignOut: [`${origen}/login`],
                  responseType: 'code' as const,
                },
              }
            : {}),
        },
      },
    },
  })
  cognitoUserPoolsTokenProvider.setKeyValueStorage(almacenamientoSesion)
} else {
  console.error(
    'Cognito no está configurado: agrega VITE_COGNITO_USER_POOL_ID y VITE_COGNITO_CLIENT_ID ' +
      'en .env.local y reinicia "npm run dev".',
  )
}
