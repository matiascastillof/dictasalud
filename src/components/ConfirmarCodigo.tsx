import { useState, type SyntheticEvent } from 'react'
import { ErrorRegistro, confirmarRegistro, reenviarConfirmacion, type ResultadoConfirmacion } from '../services/profesionales'

/**
 * Pide el código de 6 dígitos que Cognito envía al correo para confirmar la cuenta.
 * Se usa al terminar el registro y desde /confirmar (si se cerró la página antes).
 */
export default function ConfirmarCodigo({
  correo,
  titulo,
  alConfirmar,
}: {
  correo: string
  titulo: string
  alConfirmar: (resultado: ResultadoConfirmacion) => void
}) {
  const [codigo, setCodigo] = useState('')
  const [errorCodigo, setErrorCodigo] = useState<string>()
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [reenvio, setReenvio] = useState<'enviando' | 'enviado' | null>(null)

  async function alEnviar(e: SyntheticEvent<HTMLFormElement>) {
    e.preventDefault()
    const limpio = codigo.replace(/\s/g, '')
    if (!/^\d{6}$/.test(limpio)) {
      setErrorCodigo('Ingresa el código de 6 dígitos que te enviamos.')
      return
    }
    setErrorCodigo(undefined)
    setError(null)
    setEnviando(true)
    try {
      alConfirmar(await confirmarRegistro(correo, limpio))
    } catch (err) {
      const mensaje = err instanceof ErrorRegistro ? err.message : 'No pudimos conectar con el servidor.'
      if (err instanceof ErrorRegistro && err.campo === 'codigo') setErrorCodigo(mensaje)
      else setError(mensaje)
      setEnviando(false)
    }
  }

  async function reenviar() {
    setReenvio('enviando')
    setError(null)
    try {
      await reenviarConfirmacion(correo)
      setReenvio('enviado')
    } catch (err) {
      setReenvio(null)
      setError(err instanceof ErrorRegistro ? err.message : 'No pudimos reenviar el código.')
    }
  }

  return (
    <div className="registro-tarjeta registro-listo">
      <div className="listo-icono" aria-hidden="true">
        <svg viewBox="0 0 24 24">
          <path d="M3 7l9 6 9-6M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" />
        </svg>
      </div>
      <h1>{titulo}</h1>
      <p>
        Te enviamos un código de 6 dígitos a <strong>{correo}</strong>. Ingrésalo para activar tu cuenta.
      </p>

      {error && (
        <div className="registro-alerta login-alerta" role="alert">
          <p>{error}</p>
        </div>
      )}

      <form noValidate onSubmit={alEnviar} className="campos">
        <label className={`campo ${errorCodigo ? 'con-error' : ''}`}>
          <span className="campo-etiqueta">Código de confirmación</span>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            placeholder="123456"
            value={codigo}
            onChange={(e) => {
              setCodigo(e.target.value.replace(/[^\d\s]/g, ''))
              setErrorCodigo(undefined)
            }}
          />
          {errorCodigo && (
            <span className="campo-error" role="alert">
              {errorCodigo}
            </span>
          )}
        </label>
        <button type="submit" className="boton-registro login-boton" disabled={enviando}>
          {enviando ? 'Confirmando…' : 'Confirmar cuenta'}
        </button>
      </form>

      <p className="registro-nota">¿No lo encuentras? Revisa la carpeta de spam o promociones.</p>
      <button
        type="button"
        className="boton-volver"
        onClick={reenviar}
        disabled={reenvio !== null}
      >
        {reenvio === 'enviando' ? 'Reenviando…' : reenvio === 'enviado' ? 'Código reenviado ✓' : 'Reenviar código'}
      </button>
    </div>
  )
}
