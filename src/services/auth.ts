import {
  confirmResetPassword,
  resetPassword,
  signIn,
  signInWithRedirect,
  signOut,
} from 'aws-amplify/auth'
import { authConfigurado, googleConfigurado } from '../lib/amplify'
import { api, ErrorApi } from './api'

const SIN_CONEXION = 'El inicio de sesión no está disponible por ahora. Inténtalo más tarde.'

export class ErrorAuth extends Error {
  codigo?: string
  constructor(mensaje: string, codigo?: string) {
    super(mensaje)
    this.name = 'ErrorAuth'
    this.codigo = codigo
  }
}

/** Nombre del error que devuelve Cognito (por ejemplo, "NotAuthorizedException"). */
export const nombreError = (err: unknown) => (err instanceof Error ? err.name : '')

const DEMASIADOS = new Set([
  'LimitExceededException',
  'TooManyRequestsException',
  'TooManyFailedAttemptsException',
])

export async function iniciarSesion(correo: string, contrasena: string): Promise<void> {
  if (!authConfigurado) throw new ErrorAuth(SIN_CONEXION)

  const entrar = () => signIn({ username: correo.trim().toLowerCase(), password: contrasena })
  try {
    let resultado
    try {
      resultado = await entrar()
    } catch (err) {
      // Amplify cree que ya hay una sesión (por ejemplo, con tokens vencidos o de otra cuenta), pero la
      // página no la ve: sin esto, el botón no hace nada. Se cierra esa sesión local y se entra de nuevo.
      if (nombreError(err) !== 'UserAlreadyAuthenticatedException') throw err
      await signOut().catch(() => undefined)
      resultado = await entrar()
    }
    const { nextStep } = resultado
    if (nextStep.signInStep === 'DONE') return
    if (nextStep.signInStep === 'CONFIRM_SIGN_UP') {
      throw new ErrorAuth(
        'Aún no confirmas tu cuenta. Ingresa el código que te enviamos por correo.',
        'email_not_confirmed',
      )
    }
    console.error('Cognito: paso de inicio de sesión no soportado:', nextStep.signInStep)
    throw new ErrorAuth('No pudimos iniciar sesión. Inténtalo nuevamente en unos minutos.')
  } catch (err) {
    if (err instanceof ErrorAuth) throw err
    const nombre = nombreError(err)
    console.error('Cognito:', err)
    if (nombre === 'NotAuthorizedException' || nombre === 'UserNotFoundException') {
      throw new ErrorAuth('Correo o contraseña incorrectos.')
    }
    if (nombre === 'UserNotConfirmedException') {
      throw new ErrorAuth(
        'Aún no confirmas tu cuenta. Ingresa el código que te enviamos por correo.',
        'email_not_confirmed',
      )
    }
    if (DEMASIADOS.has(nombre)) {
      throw new ErrorAuth('Demasiados intentos. Espera unos minutos e inténtalo de nuevo.')
    }
    throw new ErrorAuth('No pudimos iniciar sesión. Inténtalo nuevamente en unos minutos.')
  }
}

/** Redirige a Google; al volver, Cognito deja la sesión iniciada en /login. */
export async function iniciarConGoogle(): Promise<void> {
  if (!googleConfigurado) {
    console.error('Falta VITE_COGNITO_DOMAIN para entrar con Google.')
    throw new ErrorAuth('El acceso con Google no está disponible por ahora. Usa tu correo y contraseña.')
  }
  try {
    await signInWithRedirect({ provider: 'Google' })
  } catch (err) {
    if (nombreError(err) === 'UserAlreadyAuthenticatedException') return
    console.error('Cognito (Google):', err)
    throw new ErrorAuth('No pudimos conectar con Google. Inténtalo nuevamente.')
  }
}

/**
 * Envía un código para restablecer la contraseña. Por seguridad no revela si el
 * correo tiene cuenta: la pantalla siempre muestra el mismo mensaje.
 */
export async function enviarRecuperacion(correo: string): Promise<void> {
  if (!authConfigurado) throw new ErrorAuth(SIN_CONEXION)
  try {
    await resetPassword({ username: correo.trim().toLowerCase() })
  } catch (err) {
    const nombre = nombreError(err)
    console.error('Cognito (recuperación):', err)
    if (DEMASIADOS.has(nombre)) {
      throw new ErrorAuth('Ya enviamos varios correos. Espera unos minutos antes de pedir otro.')
    }
    // Correo sin cuenta o sin confirmar: se responde igual que si existiera.
    if (nombre === 'UserNotFoundException' || nombre === 'InvalidParameterException') return
    throw new ErrorAuth('No pudimos enviar el correo. Inténtalo nuevamente en unos minutos.')
  }
}

/** Crea la nueva contraseña con el código recibido por correo. */
export async function confirmarRecuperacion(correo: string, codigo: string, nueva: string): Promise<void> {
  if (!authConfigurado) throw new ErrorAuth(SIN_CONEXION)
  try {
    await confirmResetPassword({
      username: correo.trim().toLowerCase(),
      confirmationCode: codigo.trim(),
      newPassword: nueva,
    })
  } catch (err) {
    const nombre = nombreError(err)
    console.error('Cognito (nueva contraseña):', err)
    if (nombre === 'CodeMismatchException') throw new ErrorAuth('El código no es correcto. Revísalo e inténtalo de nuevo.', 'codigo')
    if (nombre === 'ExpiredCodeException') throw new ErrorAuth('El código expiró. Solicita uno nuevo.', 'codigo')
    if (nombre === 'InvalidPasswordException') throw new ErrorAuth('La contraseña es muy débil. Cumple todos los requisitos.', 'contrasena')
    if (DEMASIADOS.has(nombre)) throw new ErrorAuth('Demasiados intentos. Espera unos minutos e inténtalo de nuevo.')
    throw new ErrorAuth('No pudimos cambiar tu contraseña. Inténtalo nuevamente.')
  }
}

/** Clave de localStorage que avisa a las demás pestañas que se cerró la sesión. */
export const AVISO_CIERRE = 'dictamed-cierre-sesion'

/** Borra la sesión solo de este navegador (sin llamar al servidor). */
export async function cerrarSesionLocal(): Promise<void> {
  try {
    await signOut()
  } catch (err) {
    console.error('Cognito (cerrar sesión local):', err)
  }
}

/**
 * Cierra la sesión en todos los dispositivos (revoca los tokens en Cognito), la
 * borra de este navegador y avisa a las demás pestañas para que también salgan.
 */
export async function cerrarSesion(): Promise<void> {
  try {
    await signOut({ global: true })
  } catch (err) {
    // Sin red o token ya vencido: al menos se borra la sesión de este navegador.
    console.error('Cognito (cerrar sesión):', err)
    await cerrarSesionLocal()
  }
  try {
    localStorage.setItem(AVISO_CIERRE, String(Date.now()))
    localStorage.removeItem(AVISO_CIERRE)
  } catch {
    // Sin almacenamiento disponible.
  }
  // Borra el lugar que guardaban en este navegador las versiones anteriores (ahora se guarda en la cuenta).
  try {
    for (const nombre of Object.keys(localStorage)) {
      if (nombre.startsWith('dictamed-lugar-trabajo')) localStorage.removeItem(nombre)
    }
  } catch {
    // Sin almacenamiento disponible: no hay nada que borrar.
  }
}

/**
 * true si el usuario ya completó su ficha de profesional, false si no existe y
 * null si no se pudo comprobar (error de red o del servidor).
 */
export async function tienePerfil(): Promise<boolean | null> {
  try {
    await api('/perfil')
    return true
  } catch (err) {
    if (err instanceof ErrorApi && err.status === 404) return false
    console.error('API (perfil):', err)
    return null
  }
}
