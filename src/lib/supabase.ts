import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// La URL debe ser la base del proyecto (https://xxxx.supabase.co). Si se pegó la URL
// de la API REST (.../rest/v1/), se recorta para no duplicar la ruta.
export const url = import.meta.env.VITE_SUPABASE_URL?.trim().replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '')
export const clave = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

/** Marca de cuándo se cerró la página por última vez (ver descartarSesionAbandonada). */
const CLAVE_SALIDA = 'dictamed-salida'
/** Más tiempo que esto fuera de la página ya no cuenta como recarga, sino como salida. */
const MARGEN_RECARGA_MS = 15_000

/**
 * Almacenamiento de la sesión:
 * - Los tokens van en sessionStorage, que el navegador borra al cerrar la pestaña o
 *   la ventana: al volver a entrar hay que iniciar sesión de nuevo.
 * - El "code verifier" de PKCE va en localStorage, porque los enlaces de los correos
 *   (confirmar cuenta, restablecer contraseña) se abren en otra pestaña y lo necesitan.
 *   No da acceso por sí solo y Supabase lo borra al usarlo.
 */
const almacenamiento: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = {
  getItem: (k) => elegir(k)?.getItem(k) ?? null,
  setItem: (k, v) => elegir(k)?.setItem(k, v),
  removeItem: (k) => elegir(k)?.removeItem(k),
}

function elegir(k: string): Storage | null {
  try {
    return k.endsWith('-code-verifier') ? localStorage : sessionStorage
  } catch {
    return null
  }
}

/**
 * Algunos navegadores restauran sessionStorage al reabrir una pestaña cerrada
 * (Ctrl+Shift+T o "continuar donde lo dejaste"). Si la página estuvo cerrada más
 * que una simple recarga, se descarta la sesión guardada antes de crear el cliente.
 */
function descartarSesionAbandonada() {
  try {
    // Sesiones guardadas en localStorage por versiones anteriores: ya no se usan.
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith('sb-') && k.endsWith('-auth-token')) localStorage.removeItem(k)
    }
    const salida = Number(sessionStorage.getItem(CLAVE_SALIDA))
    sessionStorage.removeItem(CLAVE_SALIDA)
    if (salida && Date.now() - salida > MARGEN_RECARGA_MS) {
      for (const k of Object.keys(sessionStorage)) {
        if (k.startsWith('sb-') && k.endsWith('-auth-token')) sessionStorage.removeItem(k)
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

// Si faltan las claves, el resto de la web sigue funcionando; solo falla lo que usa la BD.
export const supabase: SupabaseClient | null = url && clave
  ? createClient(url, clave, { auth: { flowType: 'pkce', storage: almacenamiento, persistSession: true } })
  : null

if (!supabase) {
  console.error(
    'Supabase no está configurado: agrega VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY ' +
      'en .env.local y reinicia "npm run dev".',
  )
}
