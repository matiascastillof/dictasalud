import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ETIQUETAS_ESTADO,
  ErrorTranscripcion,
  borrarTranscripcion,
  listarTranscripciones,
  obtenerTranscripcion,
  type DetalleTranscripcion,
  type Transcripcion,
} from '../services/transcripciones'
import InformeAudio from '../components/InformeAudio'

const FECHA = new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short' })

function duracion(seg: string | null) {
  const s = Math.round(Number(seg ?? 0))
  if (!s) return ''
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`
}

export default function Historial() {
  const [items, setItems] = useState<Transcripcion[]>([])
  const [siguiente, setSiguiente] = useState<string | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [abierta, setAbierta] = useState<DetalleTranscripcion | null>(null)

  const cargar = useCallback(async (cursor: string | null) => {
    try {
      const r = await listarTranscripciones(cursor)
      setItems((previos) => [...previos, ...r.items])
      setSiguiente(r.siguiente)
    } catch (err) {
      setError(err instanceof ErrorTranscripcion ? err.message : 'No pudimos cargar tus transcripciones.')
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => {
    let activo = true
    listarTranscripciones()
      .then((r) => {
        if (!activo) return
        setItems(r.items)
        setSiguiente(r.siguiente)
      })
      .catch((err) => {
        if (activo) setError(err instanceof ErrorTranscripcion ? err.message : 'No pudimos cargar tus transcripciones.')
      })
      .finally(() => {
        if (activo) setCargando(false)
      })
    return () => {
      activo = false
    }
  }, [])

  function verMas() {
    setCargando(true)
    setError(null)
    void cargar(siguiente)
  }

  async function ver(id: string) {
    if (abierta?.id === id) return setAbierta(null)
    try {
      setAbierta(await obtenerTranscripcion(id))
    } catch (err) {
      setError(err instanceof ErrorTranscripcion ? err.message : 'No pudimos abrir la transcripción.')
    }
  }

  async function borrar(id: string) {
    if (!window.confirm('¿Borrar esta transcripción? No se puede deshacer.')) return
    try {
      await borrarTranscripcion(id)
      setItems((previos) => previos.filter((t) => t.id !== id))
      if (abierta?.id === id) setAbierta(null)
    } catch (err) {
      setError(err instanceof ErrorTranscripcion ? err.message : 'No pudimos borrar la transcripción.')
    }
  }

  return (
    <div className="privada-pagina">
      <header className="privada-cabecera">
        <h1>Mis transcripciones</h1>
        <p>Aquí encontrarás los textos de los audios que transcribiste. Los audios se borran al día siguiente; el texto queda guardado.</p>
      </header>

      {error && (
        <div className="registro-alerta" role="alert">
          <p>{error}</p>
        </div>
      )}

      {!cargando && items.length === 0 && !error ? (
        <section className="registro-tarjeta historial-vacio">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6" />
          </svg>
          <h2>Aún no tienes transcripciones</h2>
          <p>Cuando subas tu primer audio, aparecerá aquí.</p>
          <Link className="boton-registro" to="../transcribir">
            Crear mi primera transcripción
          </Link>
        </section>
      ) : (
        <ul className="historial-lista">
          {items.map((t) => (
            <li key={t.id} className="registro-tarjeta historial-item">
              <div className="historial-item-cabecera">
                <span>
                  {FECHA.format(new Date(t.creado_en))}
                  {duracion(t.duracion_seg) && ` · ${duracion(t.duracion_seg)}`}
                </span>
                <span className="historial-estado">{ETIQUETAS_ESTADO[t.estado]}</span>
              </div>
              {abierta?.id === t.id && (
                <>
                  <InformeAudio
                    key={abierta.id}
                    id={abierta.id}
                    texto={abierta.texto ?? ''}
                    estado={abierta.informe_estado}
                    informe={abierta.informe}
                  />
                  <textarea
                    className="transcribir-texto"
                    readOnly
                    rows={10}
                    value={abierta.texto || 'No se reconoció texto en este audio.'}
                    aria-label="Texto transcrito"
                  />
                </>
              )}
              <div className="transcribir-acciones">
                {t.estado === 'completada' && (
                  <button type="button" className="boton-volver" onClick={() => ver(t.id)}>
                    {abierta?.id === t.id ? 'Ocultar texto' : 'Ver texto'}
                  </button>
                )}
                {t.estado !== 'procesando' && (
                  <button type="button" className="boton-volver" onClick={() => borrar(t.id)}>
                    Borrar
                  </button>
                )}
              </div>
            </li>
          ))}
          {siguiente && (
            <li className="historial-mas">
              <button type="button" className="boton-volver" disabled={cargando} onClick={verMas}>
                Ver más
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
