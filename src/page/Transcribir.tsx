import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAreaPrivada } from '../hooks/useAreaPrivada'
import {
  ErrorTranscripcion,
  MAX_AUDIO_MB,
  esperarTranscripcion,
  tipoAudio,
  transcribirArchivo,
  type DetalleTranscripcion,
} from '../services/transcripciones'
import InformeAudio from '../components/InformeAudio'

type Audio = { url: string; nombre: string; archivo: File }
type Fase =
  | { tipo: 'listo' }
  | { tipo: 'subiendo'; avance: number }
  | { tipo: 'procesando' }
  | { tipo: 'completada'; texto: string; detalle: DetalleTranscripcion }

export default function Transcribir() {
  const { perfil } = useAreaPrivada()
  const [audio, setAudio] = useState<Audio | null>(null)
  const [fase, setFase] = useState<Fase>({ tipo: 'listo' })
  const [error, setError] = useState<string | null>(null)
  const [copiado, setCopiado] = useState(false)
  const cancelar = useRef<AbortController | null>(null)

  // Libera la memoria del audio anterior.
  useEffect(() => {
    return () => {
      if (audio) URL.revokeObjectURL(audio.url)
    }
  }, [audio])

  // Al salir de la página deja de consultar el estado.
  useEffect(() => () => cancelar.current?.abort(), [])

  useEffect(() => {
    if (!copiado) return
    const id = window.setTimeout(() => setCopiado(false), 2000)
    return () => window.clearTimeout(id)
  }, [copiado])

  function alSubir(e: ChangeEvent<HTMLInputElement>) {
    const archivo = e.target.files?.[0]
    e.target.value = ''
    if (!archivo) return
    if (!tipoAudio(archivo)) {
      setError('Formato no admitido. Usa MP3, M4A, WAV, WEBM, OGG o FLAC.')
      return
    }
    if (archivo.size > MAX_AUDIO_MB * 1024 * 1024) {
      setError(`El archivo supera los ${MAX_AUDIO_MB} MB.`)
      return
    }
    setError(null)
    setFase({ tipo: 'listo' })
    setAudio({ url: URL.createObjectURL(archivo), nombre: archivo.name, archivo })
  }

  async function transcribir() {
    if (!audio) return
    setError(null)
    cancelar.current?.abort()
    const control = new AbortController()
    cancelar.current = control
    try {
      setFase({ tipo: 'subiendo', avance: 0 })
      const id = await transcribirArchivo(audio.archivo, (avance) => setFase({ tipo: 'subiendo', avance }))
      setFase({ tipo: 'procesando' })
      const t = await esperarTranscripcion(id, control.signal)
      if (t.estado === 'completada') {
        setFase({ tipo: 'completada', texto: t.texto ?? '', detalle: t })
      } else {
        setFase({ tipo: 'listo' })
        setError('No pudimos transcribir este audio. Revisa que se escuche bien e inténtalo de nuevo.')
      }
    } catch (err) {
      if (control.signal.aborted) return
      setFase({ tipo: 'listo' })
      setError(err instanceof ErrorTranscripcion ? err.message : 'Ocurrió un error inesperado. Inténtalo nuevamente.')
    }
  }

  function descartar() {
    cancelar.current?.abort()
    setAudio(null)
    setFase({ tipo: 'listo' })
    setError(null)
  }

  const ocupado = fase.tipo === 'subiendo' || fase.tipo === 'procesando'

  return (
    <div className="privada-pagina">
      <header className="privada-cabecera">
        <h1>Nueva transcripción</h1>
        <p>Hola, {perfil.nombre}. Graba tu consulta o sube un audio para convertirlo en una nota clínica.</p>
      </header>

      {error && (
        <div className="registro-alerta" role="alert">
          <p>{error}</p>
        </div>
      )}

      {!audio ? (
        <div className="transcribir-opciones">
          <Link to="../consulta" className="registro-tarjeta transcribir-opcion transcribir-subir">
            <span className="transcribir-microfono" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3" />
              </svg>
            </span>
            <h2>Grabar consulta</h2>
            <p>Dicta tu nota y obtén la transcripción al terminar.</p>
          </Link>

          <label className="registro-tarjeta transcribir-opcion transcribir-subir">
            <span className="transcribir-microfono secundario" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M12 16V4M7 9l5-5 5 5M5 20h14" />
              </svg>
            </span>
            <h2>Subir audio</h2>
            <p>MP3, M4A, WAV, OGG o WEBM, hasta {MAX_AUDIO_MB} MB.</p>
            <input type="file" accept="audio/*,.m4a,.mp3,.wav,.ogg,.webm,.flac" className="sr-only" onChange={alSubir} />
          </label>
        </div>
      ) : (
        <section className="registro-tarjeta transcribir-listo">
          <p className="perfil-subtitulo">
            {fase.tipo === 'completada' ? 'Transcripción lista' : 'Archivo listo'}
          </p>
          <h2>{audio.nombre}</h2>
          <audio controls src={audio.url} />

          {fase.tipo === 'subiendo' && (
            <p className="transcribir-nota" aria-live="polite">
              Subiendo audio… {Math.round(fase.avance * 100)}%
            </p>
          )}
          {fase.tipo === 'procesando' && (
            <p className="transcribir-nota" aria-live="polite">
              Transcribiendo… Suele tardar menos que la duración del audio. Puedes dejar esta página: el
              resultado quedará en Mis transcripciones.
            </p>
          )}
          {fase.tipo === 'completada' && (
            <InformeAudio
              key={fase.detalle.id}
              id={fase.detalle.id}
              texto={fase.texto}
              estado={fase.detalle.informe_estado}
              informe={fase.detalle.informe}
            />
          )}
          {fase.tipo === 'completada' && (
            <textarea
              className="transcribir-texto"
              readOnly
              value={fase.texto || 'No se reconoció texto en este audio.'}
              rows={12}
              aria-label="Texto transcrito"
            />
          )}

          <div className="transcribir-acciones">
            <button type="button" className="boton-volver" onClick={descartar}>
              {fase.tipo === 'completada' ? 'Nueva transcripción' : 'Descartar'}
            </button>
            {fase.tipo === 'completada' ? (
              <button
                type="button"
                className="boton-registro"
                onClick={() => navigator.clipboard.writeText(fase.texto).then(() => setCopiado(true))}
              >
                {copiado ? 'Copiado' : 'Copiar texto'}
              </button>
            ) : (
              <button type="button" className="boton-registro" disabled={ocupado} onClick={transcribir}>
                {ocupado ? 'Transcribiendo…' : 'Transcribir'}
              </button>
            )}
          </div>
        </section>
      )}
    </div>
  )
}
