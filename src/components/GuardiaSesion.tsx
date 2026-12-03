import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import '../css/GuardiaSesion.css'
import { useSesion } from '../hooks/useSesion'
import { supabase } from '../lib/supabase'
import { AVISO_CIERRE, cerrarSesion } from '../services/auth'

/** Minutos sin actividad tras los cuales se cierra la sesión. */
const INACTIVIDAD_MS = 15 * 60_000
/** Segundos de aviso antes del cierre, para poder seguir conectado. */
const AVISO_MS = 60_000

const EVENTOS_ACTIVIDAD = ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart', 'wheel'] as const

/**
 * Protege la sesión mientras está abierta:
 * - La cierra tras 15 minutos sin actividad (avisando 1 minuto antes).
 * - Si se cierra en otra pestaña, la cierra también en esta.
 * En ambos casos lleva a /login.
 */
export default function GuardiaSesion() {
  const { usuario } = useSesion()
  const navigate = useNavigate()
  // Se inicializa en el efecto de abajo, al llegar la sesión.
  const ultimaActividad = useRef(0)
  const [restante, setRestante] = useState<number | null>(null)
  const cerrando = useRef(false)

  const expulsar = useCallback(
    async (motivo: 'inactividad' | 'cerrada') => {
      if (cerrando.current) return
      cerrando.current = true
      setRestante(null)
      if (motivo === 'inactividad') await cerrarSesion()
      else await supabase?.auth.signOut({ scope: 'local' })
      navigate(`/login?motivo=${motivo}`, { replace: true })
    },
    [navigate],
  )

  // Al iniciar sesión, se parte de cero.
  useEffect(() => {
    if (!usuario) return
    cerrando.current = false
    ultimaActividad.current = Date.now()
  }, [usuario])

  // Cuenta la inactividad. Se compara con la hora real (no con temporizadores),
  // porque los navegadores frenan los temporizadores de las pestañas en segundo plano.
  useEffect(() => {
    if (!usuario) return
    const avisando = { valor: false }

    const alActividad = () => {
      if (!avisando.valor) ultimaActividad.current = Date.now()
    }
    const revisar = () => {
      const quedan = INACTIVIDAD_MS - (Date.now() - ultimaActividad.current)
      if (quedan <= 0) {
        void expulsar('inactividad')
      } else if (quedan <= AVISO_MS) {
        avisando.valor = true
        setRestante(Math.ceil(quedan / 1000))
      } else if (avisando.valor) {
        avisando.valor = false
        setRestante(null)
      }
    }

    for (const ev of EVENTOS_ACTIVIDAD) window.addEventListener(ev, alActividad, { passive: true })
    document.addEventListener('visibilitychange', revisar)
    const intervalo = window.setInterval(revisar, 1000)
    return () => {
      for (const ev of EVENTOS_ACTIVIDAD) window.removeEventListener(ev, alActividad)
      document.removeEventListener('visibilitychange', revisar)
      window.clearInterval(intervalo)
      setRestante(null)
    }
  }, [usuario, expulsar])

  // Cierre de sesión hecho en otra pestaña.
  useEffect(() => {
    if (!usuario) return
    const alCambio = (e: StorageEvent) => {
      if (e.key === AVISO_CIERRE && e.newValue) void expulsar('cerrada')
    }
    window.addEventListener('storage', alCambio)
    return () => window.removeEventListener('storage', alCambio)
  }, [usuario, expulsar])

  if (!usuario || restante === null) return null

  return (
    <div className="guardia-fondo">
      <div
        className="guardia-aviso"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="guardia-titulo"
        aria-describedby="guardia-texto"
      >
        <h2 id="guardia-titulo">¿Sigues ahí?</h2>
        <p id="guardia-texto">
          Por seguridad, tu sesión se cerrará en <strong>{restante} s</strong> por inactividad.
        </p>
        <div className="guardia-acciones">
          <button type="button" className="guardia-salir" onClick={() => void expulsar('inactividad')}>
            Cerrar sesión
          </button>
          <button
            type="button"
            className="guardia-seguir"
            autoFocus
            onClick={() => {
              ultimaActividad.current = Date.now()
              setRestante(null)
            }}
          >
            Seguir conectado
          </button>
        </div>
      </div>
    </div>
  )
}
