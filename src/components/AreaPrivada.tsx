import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import '../css/Register.css'
import '../css/AreaPrivada.css'
import { useSesion } from '../hooks/useSesion'
import type { ContextoPrivado } from '../hooks/useAreaPrivada'
import { cerrarSesion } from '../services/auth'
import { obtenerPerfil, type Perfil } from '../services/profesionales'
import { PROFESIONES } from '../data/especialidades'
import type { Lugar } from './LugarTrabajo'
import { guardarLugar, leerLugar, nombreLugar } from '../utils/lugar'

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

/** Si el enlace del correo de confirmación falló, Supabase lo indica en la URL. */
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
  const [lugar, setLugar] = useState<Lugar | null>(null)

  function elegirLugar(nuevo: Lugar | null) {
    setLugar(nuevo)
    if (perfil) guardarLugar(perfil.id, nuevo)
  }

  useEffect(() => {
    if (cargando) return
    if (!usuario) {
      if (!invalido) navigate('/login', { replace: true })
      return
    }
    let activo = true
    obtenerPerfil(usuario.id)
      .then((p) => {
        if (!activo) return
        // Entró con Google pero no ha completado su ficha.
        if (!p) navigate('/registro', { replace: true })
        else {
          setLugar(leerLugar(p.id))
          setPerfil(p)
        }
      })
      .catch(() => {
        // Error de red o de la base de datos: no se asume que falte la ficha.
        if (activo) setErrorPerfil(true)
      })
    return () => {
      activo = false
    }
  }, [usuario, cargando, invalido, navigate, intento])

  // Si se cambia el lugar en otra pestaña, se actualiza también en esta.
  const idPerfil = perfil?.id
  useEffect(() => {
    if (!idPerfil) return
    const alCambiarOtraPestana = () => setLugar(leerLugar(idPerfil))
    window.addEventListener('storage', alCambiarOtraPestana)
    return () => window.removeEventListener('storage', alCambiarOtraPestana)
  }, [idPerfil])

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
                    <small className={lugar ? undefined : 'pendiente'}>
                      {lugar ? nombreLugar(lugar) : 'Sin elegir'}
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
          <Outlet context={{ usuario, perfil, lugar, elegirLugar } satisfies ContextoPrivado} />
        </main>
      </div>
    </div>
  )
}
