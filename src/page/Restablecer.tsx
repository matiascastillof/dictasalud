import { useState, type SyntheticEvent } from 'react'
import { Link } from 'react-router-dom'
import '../css/Register.css'
import '../css/Login.css'
import NuevaContrasena from '../components/NuevaContrasena'
import { ErrorAuth, confirmarRecuperacion, enviarRecuperacion } from '../services/auth'
import { validarConfirmacion, validarContrasena } from '../utils/contrasena'

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

type Errores = { correo?: string; codigo?: string; contrasena?: string; confirmacion?: string }

// Página para crear una nueva contraseña con el código que llega por correo (/restablecer?correo=...).
export default function Restablecer() {
  const [correo, setCorreo] = useState(() => new URLSearchParams(window.location.search).get('correo') ?? '')
  const [codigo, setCodigo] = useState('')
  const [contrasena, setContrasena] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [errores, setErrores] = useState<Errores>({})
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [reenvio, setReenvio] = useState<'enviando' | 'enviado' | null>(null)
  const [listo, setListo] = useState(false)

  async function alEnviar(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    const t = correo.trim()
    const limpio = codigo.replace(/\s/g, '')
    const nuevos: Errores = {
      correo: !t ? 'Ingresa tu correo electrónico.' : !CORREO.test(t) ? 'Revisa el formato del correo.' : undefined,
      codigo: /^\d{6}$/.test(limpio) ? undefined : 'Ingresa el código de 6 dígitos que te enviamos.',
      contrasena: validarContrasena(contrasena, t),
      confirmacion: validarConfirmacion(contrasena, confirmacion),
    }
    setErrores(nuevos)
    setError(null)
    if (Object.values(nuevos).some(Boolean)) return

    setEnviando(true)
    try {
      await confirmarRecuperacion(t, limpio, contrasena)
      setListo(true)
    } catch (err) {
      if (err instanceof ErrorAuth && err.codigo === 'codigo') setErrores((x) => ({ ...x, codigo: err.message }))
      else if (err instanceof ErrorAuth && err.codigo === 'contrasena') setErrores((x) => ({ ...x, contrasena: err.message }))
      else setError(err instanceof ErrorAuth ? err.message : 'No pudimos conectar con el servidor.')
    } finally {
      setEnviando(false)
    }
  }

  async function reenviar() {
    const t = correo.trim()
    if (!CORREO.test(t)) {
      setErrores((x) => ({ ...x, correo: 'Ingresa tu correo para enviarte un código nuevo.' }))
      return
    }
    setReenvio('enviando')
    setError(null)
    try {
      await enviarRecuperacion(t)
      setReenvio('enviado')
    } catch (err) {
      setReenvio(null)
      setError(err instanceof ErrorAuth ? err.message : 'No pudimos enviar el código.')
    }
  }

  return (
    <div className="registro">
      <main className="registro-contenedor login-contenedor">
        <div className="registro-tarjeta">
          {listo ? (
            <>
              <h1 className="login-titulo">Contraseña actualizada</h1>
              <p className="slide-bajada">Ya puedes iniciar sesión con tu nueva contraseña.</p>
              <Link
                className="boton-registro login-boton"
                to={`/login?correo=${encodeURIComponent(correo.trim().toLowerCase())}`}
              >
                Iniciar sesión
              </Link>
            </>
          ) : (
            <>
              <h1 className="login-titulo">Crea una nueva contraseña</h1>
              <p className="slide-bajada">
                Si existe una cuenta con ese correo, te enviamos un código de 6 dígitos. Revisa también la
                carpeta de spam.
              </p>

              {error && (
                <div className="registro-alerta login-alerta" role="alert">
                  <p>{error}</p>
                </div>
              )}

              <form noValidate onSubmit={alEnviar} className="campos">
                <label className={`campo ${errores.correo ? 'con-error' : ''}`}>
                  <span className="campo-etiqueta">Correo electrónico</span>
                  <input
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoCapitalize="off"
                    spellCheck={false}
                    value={correo}
                    onChange={(e) => {
                      setCorreo(e.target.value)
                      setErrores((x) => ({ ...x, correo: undefined }))
                    }}
                  />
                  {errores.correo && (
                    <span className="campo-error" role="alert">
                      {errores.correo}
                    </span>
                  )}
                </label>

                <label className={`campo ${errores.codigo ? 'con-error' : ''}`}>
                  <span className="campo-etiqueta">Código del correo</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={7}
                    placeholder="123456"
                    value={codigo}
                    onChange={(e) => {
                      setCodigo(e.target.value.replace(/[^\d\s]/g, ''))
                      setErrores((x) => ({ ...x, codigo: undefined }))
                    }}
                  />
                  {errores.codigo && (
                    <span className="campo-error" role="alert">
                      {errores.codigo}
                    </span>
                  )}
                </label>

                <NuevaContrasena
                  etiqueta="Nueva contraseña"
                  contrasena={contrasena}
                  confirmacion={confirmacion}
                  onContrasena={(v) => {
                    setContrasena(v)
                    setErrores((x) => ({ ...x, contrasena: undefined }))
                  }}
                  onConfirmacion={(v) => {
                    setConfirmacion(v)
                    setErrores((x) => ({ ...x, confirmacion: undefined }))
                  }}
                  errorContrasena={errores.contrasena}
                  errorConfirmacion={errores.confirmacion}
                />
                <button type="submit" className="boton-registro login-boton" disabled={enviando}>
                  {enviando ? 'Guardando…' : 'Guardar contraseña'}
                </button>
              </form>

              <button
                type="button"
                className="login-enlace login-reenviar"
                onClick={reenviar}
                disabled={reenvio !== null}
              >
                {reenvio === 'enviando' ? 'Enviando…' : reenvio === 'enviado' ? 'Código reenviado ✓' : '¿No te llegó? Enviar otro código'}
              </button>
            </>
          )}
        </div>
      </main>
    </div>
  )
}
