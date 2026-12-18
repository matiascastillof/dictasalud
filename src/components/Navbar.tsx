import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import '../css/Navbar.css'
import { useSesion } from '../hooks/useSesion'
import { cerrarSesion, tienePerfil } from '../services/auth'

type Enlace = { texto: string; href: string }

/** Usuarios que ya tienen ficha: no se vuelve a preguntar en esta pestaña. */
const conFicha = new Set<string>()

const ENLACES: Enlace[] = [
  { texto: 'Inicio', href: '/' },
  { texto: 'Cómo funciona', href: '/#como-funciona' },
  { texto: 'Funciones', href: '/#funciones' },
  { texto: 'Planes', href: '/#planes' },
  { texto: 'Preguntas', href: '/#preguntas' },
]

export default function Navbar({ enlaces = ENLACES }: { enlaces?: Enlace[] }) {
  const [menuUsuario, setMenuUsuario] = useState(false)
  const [menuMovil, setMenuMovil] = useState(false)
  const usuarioRef = useRef<HTMLDivElement>(null)
  const { usuario } = useSesion()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  // Con sesión en Cognito pero sin ficha de profesional, el registro aún no termina:
  // el menú no muestra "Sesión iniciada" ni lleva a su espacio.
  const [sinFicha, setSinFicha] = useState<string | null>(null)
  const registroPendiente = !!usuario && sinFicha === usuario.id
  const conSesion = !!usuario && !registroPendiente

  useEffect(() => {
    if (!usuario || conFicha.has(usuario.id)) return
    let activo = true
    tienePerfil().then((existe) => {
      if (!activo) return
      if (existe) conFicha.add(usuario.id)
      setSinFicha(existe === false ? usuario.id : null)
    })
    return () => {
      activo = false
    }
  }, [usuario, pathname])

  // Cierra el menú de usuario al hacer clic afuera o presionar Escape.
  useEffect(() => {
    if (!menuUsuario && !menuMovil) return
    const alClic = (e: MouseEvent) => {
      if (usuarioRef.current && !usuarioRef.current.contains(e.target as Node)) {
        setMenuUsuario(false)
      }
    }
    const alTecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuUsuario(false)
        setMenuMovil(false)
      }
    }
    document.addEventListener('mousedown', alClic)
    document.addEventListener('keydown', alTecla)
    return () => {
      document.removeEventListener('mousedown', alClic)
      document.removeEventListener('keydown', alTecla)
    }
  }, [menuUsuario, menuMovil])

  return (
    <header className="navbar">
      <Link className="navbar-marca" to="/">
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <rect width="32" height="32" rx="9" />
          <path d="M6 16h4l2-5 3 10 3-8 2 3h6" />
        </svg>
        Dictasalud
      </Link>

      <nav className={`navbar-enlaces ${menuMovil ? 'abierto' : ''}`} aria-label="Principal">
        {enlaces.map((e) => (
          <a key={e.href} href={e.href} onClick={() => setMenuMovil(false)}>
            {e.texto}
          </a>
        ))}
      </nav>

      <div className="navbar-acciones">
        <div className="navbar-usuario" ref={usuarioRef}>
          <button
            type="button"
            className={`navbar-icono ${conSesion ? 'con-sesion' : ''}`}
            aria-label={usuario ? `Cuenta de ${usuario.email}` : 'Cuenta de usuario'}
            aria-haspopup="menu"
            aria-expanded={menuUsuario}
            onClick={() => {
              setMenuUsuario((v) => !v)
              setMenuMovil(false)
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="8" r="4" />
              <path d="M4 21a8 8 0 0 1 16 0" />
            </svg>
          </button>

          {menuUsuario && (
            <div className={`navbar-menu ${conSesion ? 'navbar-menu-con-sesion' : 'navbar-menu-sin-sesion'}`} role="menu">
              {registroPendiente ? (
                <>
                  <div className="navbar-menu-bienvenida">
                    <span className="navbar-menu-sello" aria-hidden="true">
                      <svg viewBox="0 0 24 24">
                        <path d="M3 12h4l2-5 4 10 2-5h6" />
                      </svg>
                    </span>
                    <div className="navbar-menu-datos">
                      <p className="navbar-menu-titulo">Termina tu registro</p>
                      <p className="navbar-menu-texto">
                        Aún no tienes una cuenta en Dictasalud con <strong>{usuario?.email}</strong>.
                      </p>
                    </div>
                  </div>
                  <Link role="menuitem" className="navbar-menu-principal" to="/registro" onClick={() => setMenuUsuario(false)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="10" cy="8" r="3.5" />
                      <path d="M3 21a7 7 0 0 1 12.5-4.3M19 14v6M16 17h6" />
                    </svg>
                    Completar registro
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    className="navbar-menu-secundario"
                    onClick={async () => {
                      setMenuUsuario(false)
                      await cerrarSesion()
                      navigate('/login')
                    }}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M14 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                      <path d="M9 17l5-5-5-5M14 12H3" />
                    </svg>
                    Entrar con otra cuenta
                  </button>
                </>
              ) : usuario ? (
                <>
                  <div className="navbar-menu-identidad">
                    <span className="navbar-menu-avatar" aria-hidden="true">
                      {usuario.email.charAt(0).toUpperCase() || 'U'}
                    </span>
                    <div className="navbar-menu-datos">
                      <p className="navbar-menu-titulo">Sesión iniciada</p>
                      <p className="navbar-menu-correo">{usuario.email}</p>
                    </div>
                  </div>
                  <Link role="menuitem" className="navbar-menu-principal" to="/app" onClick={() => setMenuUsuario(false)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <rect x="3" y="3" width="8" height="8" rx="1.5" />
                      <rect x="13" y="3" width="8" height="5" rx="1.5" />
                      <rect x="13" y="10" width="8" height="11" rx="1.5" />
                      <rect x="3" y="13" width="8" height="8" rx="1.5" />
                    </svg>
                    Mi espacio
                  </Link>
                  <Link role="menuitem" className="navbar-menu-secundario" to="/app/perfil" onClick={() => setMenuUsuario(false)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="12" cy="8" r="3.5" />
                      <path d="M5 21a7 7 0 0 1 14 0" />
                    </svg>
                    Mi perfil
                  </Link>
                  <button
                    type="button"
                    role="menuitem"
                    className="navbar-menu-secundario"
                    onClick={async () => {
                      setMenuUsuario(false)
                      await cerrarSesion()
                      navigate('/')
                    }}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M10 17l5-5-5-5M15 12H3" />
                      <path d="M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" />
                    </svg>
                    Cerrar sesión
                  </button>
                </>
              ) : (
                <>
                  <div className="navbar-menu-bienvenida">
                    <span className="navbar-menu-sello" aria-hidden="true">
                      <svg viewBox="0 0 24 24">
                        <path d="M3 12h4l2-5 4 10 2-5h6" />
                      </svg>
                    </span>
                    <div>
                      <p className="navbar-menu-titulo">Te damos la bienvenida</p>
                      <p className="navbar-menu-texto">Entra a tu espacio para dictar y revisar tus fichas.</p>
                    </div>
                  </div>
                  <Link role="menuitem" className="navbar-menu-principal" to="/login" onClick={() => setMenuUsuario(false)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M14 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                      <path d="M9 17l5-5-5-5M14 12H3" />
                    </svg>
                    Iniciar sesión
                  </Link>
                  <p className="navbar-menu-separador">
                    <span>¿Primera vez en Dictasalud?</span>
                  </p>
                  <Link role="menuitem" className="navbar-menu-secundario" to="/registro" onClick={() => setMenuUsuario(false)}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">
                      <circle cx="10" cy="8" r="3.5" />
                      <path d="M3 21a7 7 0 0 1 12.5-4.3M19 14v6M16 17h6" />
                    </svg>
                    Crear mi cuenta
                  </Link>
                </>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          className="navbar-icono navbar-hamburguesa"
          aria-label={menuMovil ? 'Cerrar menú' : 'Abrir menú'}
          aria-expanded={menuMovil}
          onClick={() => {
            setMenuMovil((v) => !v)
            setMenuUsuario(false)
          }}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {menuMovil ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
        </button>
      </div>
    </header>
  )
}
