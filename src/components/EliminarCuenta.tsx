import { useRef, useState } from 'react'
import { ErrorRegistro, MOTIVOS_ELIMINAR, eliminarCuenta } from '../services/profesionales'

/** Botón "Eliminar cuenta" del perfil, con una ventana que pide el motivo y confirma. */
export default function EliminarCuenta({ correo }: { correo: string }) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const [motivo, setMotivo] = useState('')
  const [detalle, setDetalle] = useState('')
  const [entiendo, setEntiendo] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function abrir() {
    setMotivo('')
    setDetalle('')
    setEntiendo(false)
    setError(null)
    dialogo.current?.showModal()
  }

  async function confirmar() {
    if (!motivo) {
      setError('Selecciona el motivo por el que quieres eliminar tu cuenta.')
      return
    }
    if (!entiendo) {
      setError('Confirma que entiendes que tus datos se borrarán de forma definitiva.')
      return
    }
    setEnviando(true)
    setError(null)
    try {
      await eliminarCuenta(motivo, detalle.trim())
      // La sesión ya no existe: vuelve al inicio, que muestra la confirmación.
      window.location.replace('/?cuenta=eliminada')
    } catch (err) {
      setError(err instanceof ErrorRegistro ? err.message : 'No pudimos eliminar tu cuenta.')
      setEnviando(false)
    }
  }

  return (
    <section className="registro-tarjeta eliminar-cuenta">
      <h2 className="perfil-subtitulo">Eliminar cuenta</h2>
      <p>Borra tu cuenta y todos tus datos de Dictasalud.</p>
      <button type="button" className="boton-peligro" onClick={abrir}>
        Eliminar cuenta
      </button>

      <dialog
        ref={dialogo}
        className="eliminar-dialogo"
        aria-labelledby="eliminar-titulo"
        onCancel={(e) => enviando && e.preventDefault()}
      >
          <form
            method="dialog"
            onSubmit={(e) => {
              e.preventDefault()
              confirmar()
            }}
          >
            <h2 id="eliminar-titulo">¿Eliminar tu cuenta?</h2>
            <div className="eliminar-advertencia" role="note">
              <strong>Esta acción es definitiva y no se puede deshacer.</strong>
              <p>
                Se borrarán de forma permanente de las bases de datos de Dictasalud tu ficha, tus lugares de
                trabajo, tus minutos y tus transcripciones. Los minutos que te queden se perderán.
              </p>
              <p>
                Tu correo <strong>{correo}</strong> no quedará bloqueado: podrás volver a registrarte con él cuando
                quieras.
              </p>
            </div>

            <fieldset className="eliminar-motivos">
              <legend>¿Por qué quieres eliminar tu cuenta?</legend>
              {MOTIVOS_ELIMINAR.map((m) => (
                <label key={m} className={motivo === m ? 'elegido' : ''}>
                  <input type="radio" name="motivo" value={m} checked={motivo === m} onChange={() => setMotivo(m)} />
                  {m}
                </label>
              ))}
            </fieldset>

            <label className="campo">
              <span className="campo-etiqueta">Comentario (opcional)</span>
              <textarea
                rows={3}
                maxLength={500}
                value={detalle}
                onChange={(e) => setDetalle(e.target.value)}
                placeholder="Cuéntanos qué podríamos mejorar"
              />
            </label>

            <label className="eliminar-confirmo">
              <input type="checkbox" checked={entiendo} onChange={(e) => setEntiendo(e.target.checked)} />
              Entiendo que mis datos se borrarán de forma definitiva.
            </label>

            {error && (
              <p className="campo-error" role="alert">
                {error}
              </p>
            )}

            <div className="eliminar-botones">
              <button type="button" className="boton-volver" onClick={() => dialogo.current?.close()} disabled={enviando}>
                Cancelar
              </button>
              <button type="submit" className="boton-peligro" disabled={enviando}>
                {enviando ? 'Eliminando…' : 'Eliminar mi cuenta'}
              </button>
            </div>
          </form>
      </dialog>
    </section>
  )
}
