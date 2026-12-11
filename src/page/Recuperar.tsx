import { useState, type SyntheticEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import '../css/Register.css'
import '../css/Login.css'
import { ErrorAuth, enviarRecuperacion } from '../services/auth'

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

export default function Recuperar() {
  const navigate = useNavigate()
  const [correo, setCorreo] = useState('')
  const [errorCampo, setErrorCampo] = useState<string>()
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)

  async function alEnviar(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    const t = correo.trim()
    const err = !t ? 'Ingresa tu correo electrónico.' : !CORREO.test(t) ? 'Revisa el formato del correo.' : undefined
    setErrorCampo(err)
    setError(null)
    if (err) return

    setEnviando(true)
    try {
      await enviarRecuperacion(t)
      navigate(`/restablecer?correo=${encodeURIComponent(t.toLowerCase())}`)
    } catch (e) {
      setError(e instanceof ErrorAuth ? e.message : 'No pudimos conectar con el servidor.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="registro">
      <main className="registro-contenedor login-contenedor">
        <div className="registro-tarjeta">
            <>
              <h1 className="login-titulo">¿Olvidaste tu contraseña?</h1>
              <p className="slide-bajada">
                Ingresa tu correo y te enviaremos un código para crear una nueva.
              </p>

              {error && (
                <div className="registro-alerta login-alerta" role="alert">
                  <p>{error}</p>
                </div>
              )}

              <form noValidate onSubmit={alEnviar} className="campos">
                <label className={`campo ${errorCampo ? 'con-error' : ''}`}>
                  <span className="campo-etiqueta">Correo electrónico</span>
                  <input
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoCapitalize="off"
                    spellCheck={false}
                    placeholder="nombre@dominio.cl"
                    value={correo}
                    onChange={(e) => {
                      setCorreo(e.target.value)
                      setErrorCampo(undefined)
                    }}
                  />
                  {errorCampo && (
                    <span className="campo-error" role="alert">
                      {errorCampo}
                    </span>
                  )}
                </label>
                <button type="submit" className="boton-registro login-boton" disabled={enviando}>
                  {enviando ? 'Enviando…' : 'Enviar código'}
                </button>
              </form>
            </>
        </div>

        <p className="registro-login">
          ¿Recordaste tu contraseña? <Link to="/login">Inicia sesión</Link>
        </p>
      </main>
    </div>
  )
}
