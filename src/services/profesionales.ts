import { autoSignIn, confirmSignUp, deleteUser, resendSignUpCode, signUp } from 'aws-amplify/auth'
import { authConfigurado } from '../lib/amplify'
import { leerUsuario } from '../hooks/useSesion'
import { OTRA } from '../data/especialidades'
import { capitalizar } from '../utils/texto'
import type { DatosRegistro } from '../page/Register'
import { api, ErrorApi } from './api'
import { cerrarSesionLocal, nombreError } from './auth'

type CampoError = 'rut' | 'correo' | 'contrasena' | 'codigo'

/** Error con un mensaje listo para mostrar al usuario y el campo afectado, si se conoce. */
export class ErrorRegistro extends Error {
  campo?: CampoError
  constructor(mensaje: string, campo?: CampoError) {
    super(mensaje)
    this.name = 'ErrorRegistro'
    this.campo = campo
  }
}

export type Perfil = {
  id: string
  nombre: string
  apellidos: string
  rut: string
  correo: string
  profesion: string
  especialidad: string
  region: string
  comuna: string
  /** Plan elegido al registrarse (ver data/planes.ts). */
  plan?: string | null
  verificado?: boolean
  creado_en?: string
}

/** Datos de la ficha que se guardan en la base (sin correo ni contraseña). */
export type Ficha = Pick<Perfil, 'nombre' | 'apellidos' | 'rut' | 'profesion' | 'especialidad' | 'region' | 'comuna'> & {
  plan?: string
}

export type ResultadoRegistro = {
  /** true si el usuario debe ingresar el código enviado a su correo. */
  requiereConfirmacion: boolean
}

export type ResultadoConfirmacion = {
  /** true si la cuenta quedó confirmada pero hay que iniciar sesión para terminar. */
  requiereInicioSesion: boolean
}

const SIN_CONEXION = 'El registro no está disponible por ahora. Inténtalo más tarde.'
const DEMASIADOS = new Set(['LimitExceededException', 'TooManyRequestsException', 'TooManyFailedAttemptsException'])

function fichaDesde(datos: DatosRegistro): Ficha {
  return {
    nombre: datos.nombre,
    apellidos: datos.apellidos,
    rut: datos.rut,
    profesion: datos.profesion,
    especialidad: datos.especialidad === OTRA ? datos.especialidadOtra.trim() : datos.especialidad,
    region: datos.region,
    comuna: datos.comuna,
    ...(datos.plan ? { plan: datos.plan } : {}),
  }
}

/*
 * La ficha se guarda en la base recién cuando la cuenta está confirmada y con
 * sesión. Mientras tanto queda en este navegador, para no pedir los datos de nuevo.
 */
const CLAVE_FICHA = 'dictamed-ficha-pendiente'

function guardarFichaPendiente(correo: string, ficha: Ficha) {
  try {
    localStorage.setItem(CLAVE_FICHA, JSON.stringify({ correo, ficha }))
  } catch {
    // Sin almacenamiento: se pedirán los datos al iniciar sesión.
  }
}

/** Ficha pendiente del correo indicado, si se llenó el registro en este navegador. */
export function leerFichaPendiente(correo: string): Ficha | null {
  try {
    const guardada = JSON.parse(localStorage.getItem(CLAVE_FICHA) ?? 'null') as { correo: string; ficha: Ficha } | null
    return guardada && guardada.correo === correo.trim().toLowerCase() ? guardada.ficha : null
  } catch {
    return null
  }
}

function borrarFichaPendiente() {
  try {
    localStorage.removeItem(CLAVE_FICHA)
  } catch {
    // Sin almacenamiento disponible.
  }
}

/** Guarda la ficha del usuario con sesión en la base de datos. */
async function crearPerfil(ficha: Ficha): Promise<Perfil> {
  try {
    const perfil = await api<Perfil>('/perfil', { method: 'POST', json: ficha })
    borrarFichaPendiente()
    return perfil
  } catch (err) {
    console.error('API (crear perfil):', err)
    if (err instanceof ErrorApi) {
      if (err.codigo === 'rut_duplicado') throw new ErrorRegistro('Ya existe una cuenta registrada con este RUT.', 'rut')
      if (err.codigo === 'correo_duplicado') throw new ErrorRegistro('Ya existe una ficha con este correo.', 'correo')
      if (err.codigo === 'perfil_existente') {
        borrarFichaPendiente()
        return api<Perfil>('/perfil')
      }
      if (err.status === 400) throw new ErrorRegistro(err.message)
    }
    throw new ErrorRegistro('No pudimos completar tu registro. Inténtalo nuevamente en unos minutos.')
  }
}

/** Revisa si el RUT está libre. Ante un error de red no bloquea el registro. */
async function rutDisponible(rut: string): Promise<boolean> {
  try {
    const { disponible } = await api<{ disponible: boolean }>(`/rut-disponible?rut=${encodeURIComponent(rut)}`, {
      publica: true,
    })
    return disponible
  } catch (err) {
    console.error('API (rut disponible):', err)
    return true
  }
}

/**
 * Crea la cuenta y la ficha del profesional.
 * - Registro con correo: crea la cuenta en Cognito, que envía un código al correo.
 *   La ficha se guarda al confirmar el código (ver confirmarRegistro).
 * - Con sesión iniciada (entró con Google): guarda la ficha directamente.
 */
export async function registrarProfesional(datos: DatosRegistro): Promise<ResultadoRegistro> {
  if (!authConfigurado) throw new ErrorRegistro(SIN_CONEXION)

  const ficha = fichaDesde(datos)
  if (await leerUsuario()) {
    await crearPerfil(ficha)
    return { requiereConfirmacion: false }
  }

  // Revisa el RUT antes de crear la cuenta, para no dejar cuentas sin ficha.
  if (!(await rutDisponible(ficha.rut))) {
    throw new ErrorRegistro('Ya existe una cuenta registrada con este RUT.', 'rut')
  }

  const correo = datos.correo.trim().toLowerCase()
  guardarFichaPendiente(correo, ficha)

  try {
    const { nextStep } = await signUp({
      username: correo,
      password: datos.contrasena,
      options: { userAttributes: { email: correo }, autoSignIn: true },
    })
    if (nextStep.signUpStep === 'CONFIRM_SIGN_UP') return { requiereConfirmacion: true }
    // Cuenta confirmada sin código (configuración sin verificación por correo).
    await iniciarSesionAutomatica(correo)
    return { requiereConfirmacion: false }
  } catch (err) {
    if (err instanceof ErrorRegistro) throw err
    const nombre = nombreError(err)
    console.error('Cognito (registro):', err)
    if (nombre === 'UsernameExistsException') {
      throw new ErrorRegistro('Ya existe una cuenta con este correo. Inicia sesión.', 'correo')
    }
    if (nombre === 'InvalidPasswordException') {
      throw new ErrorRegistro('La contraseña no cumple los requisitos de seguridad.', 'contrasena')
    }
    if (nombre === 'InvalidParameterException') {
      throw new ErrorRegistro('Este correo no es válido para crear una cuenta.', 'correo')
    }
    if (nombre === 'CodeDeliveryFailureException') {
      throw new ErrorRegistro('No pudimos enviar el código a tu correo. Revisa que esté bien escrito.', 'correo')
    }
    if (DEMASIADOS.has(nombre)) {
      throw new ErrorRegistro('Demasiados intentos. Espera unos minutos e inténtalo de nuevo.')
    }
    throw new ErrorRegistro('No pudimos crear tu cuenta. Inténtalo nuevamente en unos minutos.')
  }
}

/** Inicia la sesión que dejó lista el registro y guarda la ficha pendiente. */
async function iniciarSesionAutomatica(correo: string): Promise<boolean> {
  try {
    const { isSignedIn } = await autoSignIn()
    if (!isSignedIn) return false
  } catch (err) {
    // Por ejemplo, si se recargó la página entre el registro y el código.
    console.error('Cognito (inicio automático):', err)
    return false
  }
  // Si la ficha no se puede guardar ahora, queda pendiente y el área privada
  // la guarda al entrar (ver completarFichaPendiente). La sesión ya está iniciada.
  const ficha = leerFichaPendiente(correo)
  if (ficha) {
    try {
      await crearPerfil(ficha)
    } catch (err) {
      console.error('API (guardar ficha tras confirmar):', err)
    }
  }
  return true
}

/** Confirma la cuenta con el código del correo y, si se puede, deja la sesión iniciada. */
export async function confirmarRegistro(correo: string, codigo: string): Promise<ResultadoConfirmacion> {
  if (!authConfigurado) throw new ErrorRegistro(SIN_CONEXION)
  const usuario = correo.trim().toLowerCase()
  try {
    const { nextStep } = await confirmSignUp({ username: usuario, confirmationCode: codigo.trim() })
    if (nextStep.signUpStep === 'COMPLETE_AUTO_SIGN_IN' && (await iniciarSesionAutomatica(usuario))) {
      return { requiereInicioSesion: false }
    }
    return { requiereInicioSesion: true }
  } catch (err) {
    if (err instanceof ErrorRegistro) throw err
    const nombre = nombreError(err)
    console.error('Cognito (confirmar):', err)
    if (nombre === 'CodeMismatchException') {
      throw new ErrorRegistro('El código no es correcto. Revísalo e inténtalo de nuevo.', 'codigo')
    }
    if (nombre === 'ExpiredCodeException') {
      throw new ErrorRegistro('El código expiró. Pide uno nuevo.', 'codigo')
    }
    // La cuenta ya estaba confirmada.
    if (nombre === 'NotAuthorizedException') return { requiereInicioSesion: true }
    if (DEMASIADOS.has(nombre)) {
      throw new ErrorRegistro('Demasiados intentos. Espera unos minutos e inténtalo de nuevo.')
    }
    throw new ErrorRegistro('No pudimos confirmar tu cuenta. Inténtalo nuevamente.')
  }
}

/** Reenvía el código para confirmar la cuenta. */
export async function reenviarConfirmacion(correo: string): Promise<void> {
  if (!authConfigurado) throw new ErrorRegistro(SIN_CONEXION)
  try {
    await resendSignUpCode({ username: correo.trim().toLowerCase() })
  } catch (err) {
    console.error('Cognito (reenviar código):', err)
    if (DEMASIADOS.has(nombreError(err))) {
      throw new ErrorRegistro('Ya enviamos varios códigos. Espera unos minutos antes de pedir otro.')
    }
    throw new ErrorRegistro('No pudimos reenviar el código. Inténtalo nuevamente en unos minutos.')
  }
}

/**
 * Si el usuario llenó el registro en este navegador pero confirmó su cuenta desde
 * el inicio de sesión, guarda ahora su ficha. Devuelve null si no había ficha pendiente.
 */
export async function completarFichaPendiente(correo: string): Promise<Perfil | null> {
  const ficha = leerFichaPendiente(correo)
  if (!ficha) return null
  return normalizar(await crearPerfil(ficha))
}

/** Muestra bien los nombres aunque se hayan guardado en minúsculas. */
const normalizar = (p: Perfil): Perfil => ({ ...p, nombre: capitalizar(p.nombre), apellidos: capitalizar(p.apellidos) })

/** Ficha del usuario con sesión, o null si todavía no la crea. Lanza un error si no se pudo consultar. */
export async function obtenerPerfil(): Promise<Perfil | null> {
  try {
    return normalizar(await api<Perfil>('/perfil'))
  } catch (err) {
    if (err instanceof ErrorApi && err.status === 404) return null
    // Se propaga para distinguir "no pudimos consultar" de "no existe la ficha".
    console.error('API (perfil):', err)
    throw err
  }
}

/** Motivos para eliminar la cuenta. Deben coincidir con MOTIVOS_ELIMINAR de la API (rutas/perfil.js). */
export const MOTIVOS_ELIMINAR = [
  'Ya no lo necesito',
  'Es muy caro',
  'La transcripción no es precisa',
  'Prefiero otra herramienta',
  'Tuve problemas técnicos',
  'Me preocupa la privacidad de mis datos',
  'Otro motivo',
] as const

/**
 * Elimina la cuenta: la API borra la ficha y todos sus datos y avisa a contacto@,
 * y después se borra el usuario en Cognito (el correo queda libre para registrarse otra vez).
 */
export async function eliminarCuenta(motivo: string, detalle: string): Promise<void> {
  try {
    await api<void>('/perfil', { method: 'DELETE', json: { motivo, detalle } })
  } catch (err) {
    console.error('API (eliminar cuenta):', err)
    throw new ErrorRegistro(
      err instanceof ErrorApi && err.status === 401
        ? err.message
        : 'No pudimos eliminar tu cuenta. Inténtalo de nuevo en unos minutos.',
    )
  }
  borrarFichaPendiente()
  try {
    await deleteUser()
  } catch (err) {
    // Los datos ya se borraron: si falla, al menos se cierra la sesión en este navegador.
    console.error('Cognito (eliminar usuario):', err)
    await cerrarSesionLocal()
  }
}
