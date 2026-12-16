import { useEffect, useMemo, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import '../css/Register.css'
import '../css/AreaPrivada.css'
import { useSesion } from '../hooks/useSesion'
import type { ContextoPrivado } from '../hooks/useAreaPrivada'
import { cerrarSesion } from '../services/auth'
import { completarFichaPendiente, obtenerPerfil, type Perfil } from '../services/profesionales'
import { PROFESIONES } from '../data/especialidades'
import type { Lugar } from './LugarTrabajo'
import { borrarLugarAntiguo, leerLugarAntiguo, nombreLugar } from '../utils/lugar'
import { ErrorApi } from '../services/api'
import { latido } from '../services/admin'
import { servicioLugares, traerLugarAntiguo, type LugarGuardado } from '../services/lugares'

const SECCIONES = [
  {
    ruta: 'transcribir',
    texto: 'Nueva transcripción',
    icono: <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3" />,
  },
  {
    ruta: 'historial',
    texto: 'Mis transcripciones',
    icono: <path d="M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6" />,
  },
  {
    ruta: 'perfil',
    texto: 'Mi perfil',
    icono: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21a8 8 0 0 1 16 0" />
      </>
    ),
  },
  {
    ruta: 'lugar',
    texto: 'Lugar de trabajo',
    icono: (
      <>
        <path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12Z" />
        <circle cx="12" cy="9" r="2.5" />
      </>
    ),
  },
]

/** Si un enlace de inicio de sesión (por ejemplo, el regreso desde Google) falló, viene un error en la URL. */
function enlaceInvalido() {
  const params = new URLSearchParams(window.location.search + '&' + window.location.hash.slice(1))
  return Boolean(params.get('error') || params.get('error_code'))
}

/**
 * Contenedor de las páginas solo para usuarios registrados: sin sesión lleva a
 * /login y si falta la ficha profesional lleva a /registro.
 */
export default function AreaPrivada() {
  const navigate = useNavigate()
  const { usuario, cargando } = useSesion()
  const [invalido] = useState(enlaceInvalido)
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const [errorPerfil, setErrorPerfil] = useState(false)
  const [intento, setIntento] = useState(0)
  const [lugares, setLugares] = useState<LugarGuardado[] | null>(null)
  const [errorLugares, setErrorLugares] = useState<string | null>(null)
  const lugar = lugares?.find((l) => l.actual)?.lugar ?? null

  /** Guarda un cambio de lugares en la cuenta y muestra la lista que devuelve el servidor. */
  async function cambiarLugares(accion: () => Promise<LugarGuardado[]>): Promise<boolean> {
    setErrorLugares(null)
    try {
      setLugares(await accion())
      return true
    } catch (err) {
      setErrorLugares(err instanceof ErrorApi ? err.message : 'No pudimos guardar el cambio. Inténtalo nuevamente.')
      return false
    }
  }

  const idPerfil = perfil?.id
  const servicio = useMemo(() => (idPerfil ? servicioLugares(idPerfil) : null), [idPerfil])
  const agregarLugar = (nuevo: Lugar) => cambiarLugares(() => servicio!.agregar(nuevo))
  const elegirLugar = (id: string) => cambiarLugares(() => servicio!.elegir(id))
  const quitarLugar = (id: string) => cambiarLugares(() => servicio!.quitar(id))

  useEffect(() => {
    if (cargando) return
    if (!usuario) {
      if (!invalido) navigate('/login', { replace: true })
      return
    }
    let activo = true
    obtenerPerfil()
      .then(async (p) => {
        if (!activo) return
        if (!p) {
          // Confirmó su cuenta desde el inicio de sesión: se guarda la ficha que llenó al registrarse.
          const creado = await completarFichaPendiente(usuario.email).catch(() => null)
          if (!activo) return
          if (creado) {
            setPerfil(creado)
            navigate('/app/perfil?bienvenida=1', { replace: true })
          } else {
            // Entró con Google o desde otro navegador y no ha completado su ficha.
            navigate('/registro', { replace: true })
          }
          return
        }
        setPerfil(p)
      })
      .catch(() => {
        // Error de red o de la base de datos: no se asume que falte la ficha.
        if (activo) setErrorPerfil(true)
      })
    return () => {
      activo = false
    }
  }, [usuario, cargando, invalido, navigate, intento])

  // Mientras la página está abierta y visible, avisa cada minuto que sigue conectado
  // (el panel de administración cuenta a los usuarios conectados en tiempo real).
  useEffect(() => {
    if (!idPerfil) return
    const enviar = () => {
      if (document.visibilityState === 'visible') latido()
    }
    enviar()
    const id = window.setInterval(enviar, 60_000)
    document.addEventListener('visibilitychange', enviar)
    return () => {
      window.clearInterval(id)
      document.removeEventListener('visibilitychange', enviar)
    }
  }, [idPerfil])

  // Lugares de trabajo guardados en la cuenta: se mantienen al cerrar sesión y en otros equipos.
  useEffect(() => {
    if (!idPerfil || !servicio) return
    let activo = true
    // El lugar que recordaban versiones anteriores pasa a la lista (y luego a la cuenta).
    const antiguo = leerLugarAntiguo(idPerfil)
    if (antiguo) traerLugarAntiguo(idPerfil, antiguo)
    borrarLugarAntiguo(idPerfil)

    servicio
      .listar()
      .then((lista) => {
        if (!activo) return
        setLugares(lista)
        setErrorLugares(null)
      })
      .catch(() => {
        if (!activo) return
        setLugares((actuales) => actuales ?? [])
        setErrorLugares('No pudimos cargar tus lugares de trabajo. Revisa tu conexión y recarga la página.')
      })

    // Al volver a la pestaña se actualiza, por si se cambió el lugar en otra pestaña o equipo.
    const alVolver = () => {
      if (document.visibilityState !== 'visible') return
      servicio
        .listar()
        .then((lista) => activo && setLugares(lista))
        .catch(() => {})
    }
    document.addEventListener('visibilitychange', alVolver)
    return () => {
      activo = false
      document.removeEventListener('visibilitychange', alVolver)
    }
  }, [idPerfil, servicio])

  if (!cargando && !usuario && invalido) {
    return (
      <div className="registro privada">
        <main className="privada-centro">
          <div className="registro-tarjeta privada-aviso">
            <h1>El enlace no es válido</h1>
            <p>El enlace expiró o ya fue usado. Si ya confirmaste tu cuenta, inicia sesión.</p>
            <Link className="boton-registro" to="/login">
              Iniciar sesión
            </Link>
          </div>
        </main>
      </div>
    )
  }

  if (usuario && errorPerfil) {
    return (
      <div className="registro privada">
        <main className="privada-centro">
          <div className="registro-tarjeta privada-aviso" role="alert">
            <h1>No pudimos cargar tu perfil</h1>
            <p>Revisa tu conexión e inténtalo nuevamente.</p>
            <button type="button" className="boton-registro" onClick={() => {
                setErrorPerfil(false)
                setIntento((n) => n + 1)
              }}
            >
              Reintentar
            </button>
          </div>
        </main>
      </div>
    )
  }

  if (!usuario || !perfil || perfil.id !== usuario.id) {
    return (
      <div className="registro privada">
        <main className="privada-centro">
          <p className="privada-cargando">Cargando tu espacio…</p>
        </main>
      </div>
    )
  }

  return (
    <div className="registro privada">
      <div className="privada-layout">
        <aside className="privada-menu">
          <div className="privada-usuario">
            <span className="privada-avatar" aria-hidden="true">
              {`${perfil.nombre[0] ?? ''}${perfil.apellidos[0] ?? ''}`.toUpperCase()}
            </span>
            <div>
              <strong>{perfil.nombre} {perfil.apellidos}</strong>
              <span>
                {PROFESIONES.find((p) => p.id === perfil.profesion)?.nombre ?? perfil.profesion} ·{' '}
                {perfil.especialidad}
              </span>
            </div>
          </div>

          <nav aria-label="Mi espacio">
            {SECCIONES.map((s) => (
              <NavLink key={s.ruta} to={s.ruta} className="privada-enlace">
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  {s.icono}
                </svg>
                {s.ruta === 'lugar' ? (
                  <span className="privada-enlace-texto">
                    {s.texto}
                    <small className={lugar || !lugares ? undefined : 'pendiente'}>
                      {lugar ? nombreLugar(lugar) : lugares ? 'Sin elegir' : 'Cargando…'}
                    </small>
                  </span>
                ) : (
                  s.texto
                )}
              </NavLink>
            ))}
          </nav>

          <button
            type="button"
            className="privada-salir"
            onClick={async () => {
              await cerrarSesion()
              navigate('/')
            }}
          >
            Cerrar sesión
          </button>
        </aside>

        <main className="privada-contenido">
          <Outlet
            context={
              {
                usuario,
                perfil,
                lugares,
                lugar,
                errorLugares,
                agregarLugar,
                elegirLugar,
                quitarLugar,
              } satisfies ContextoPrivado
            }
          />
        </main>
      </div>
    </div>
  )
}
