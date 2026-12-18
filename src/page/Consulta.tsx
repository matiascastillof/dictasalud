import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import '../css/Consulta.css'
import { useAreaPrivada } from '../hooks/useAreaPrivada'
import { nombreLugar } from '../utils/lugar'
import SelectorEscala from '../components/SelectorEscala'
import TablaEscalaInforme from '../components/TablaEscala'
import FinalizarInforme from '../components/FinalizarInforme'
import InformeTexto from '../components/InformeTexto'
import { ErrorApi } from '../services/api'
import { MIN_CARACTERES_IA, ordenarConIa, type InformeIa } from '../services/informeIa'
import { useRecursosInforme } from '../hooks/useRecursosInforme'
import { nuevoFolio } from '../utils/documento'
import { MOTIVOS_CONSULTA } from '../data/motivos'
import { seccionesVacias, type SeccionesInforme } from '../data/plantillaInforme'
import {
  bloquesInforme,
  informeEnHtml,
  informeEnTexto,
  tablaParaInforme,
  type TablaEscala,
  type TablaInforme,
} from '../utils/informe'
import { ErrorTranscripcion, esperarTranscripcion, transcribirArchivo } from '../services/transcripciones'
import { ErrorUso, minutosRestantes, minutosUsados, obtenerUso, registrarUso, type ResumenUso } from '../services/uso'

type Estado = 'inactivo' | 'grabando' | 'pausado' | 'terminado'

const ES_MOVIL = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)

// Reconocimiento de voz del navegador (Chrome, Edge y Safari).
type ResultadoVoz = { isFinal: boolean; 0: { transcript: string } }
type EventoVoz = { resultIndex: number; results: ArrayLike<ResultadoVoz> }
type ReconocimientoVoz = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((e: EventoVoz) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}
type ConstructorVoz = new () => ReconocimientoVoz
const ventana = window as unknown as { SpeechRecognition?: ConstructorVoz; webkitSpeechRecognition?: ConstructorVoz }
const Reconocimiento = ventana.SpeechRecognition ?? ventana.webkitSpeechRecognition

function duracion(segundos: number) {
  const m = Math.floor(segundos / 60)
  const s = segundos % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/** Agrega una frase al texto, empezando con mayúscula. */
function agregarFrase(texto: string, frase: string) {
  const limpia = frase.trim()
  if (!limpia) return texto
  const conMayuscula = limpia[0].toLocaleUpperCase('es-CL') + limpia.slice(1)
  const base = texto.trimEnd()
  return base ? `${base} ${conMayuscula}` : conMayuscula
}

export default function Consulta() {
  const { perfil, lugar } = useAreaPrivada()
  const recursos = useRecursosInforme(perfil, lugar)
  const [finalizando, setFinalizando] = useState(false)
  // Cambia con cada consulta nueva, para empezar el informe final desde cero.
  const [idConsulta, setIdConsulta] = useState(0)
  // Folio de la consulta: se mantiene en cada descarga.
  const [folio, setFolio] = useState(() => nuevoFolio())
  const [estado, setEstado] = useState<Estado>('inactivo')
  const [segundos, setSegundos] = useState(0)
  // Motivo elegido de la lista; con "Otro" se escribe a mano.
  const [motivoLista, setMotivoLista] = useState('')
  const [motivoOtro, setMotivoOtro] = useState('')
  // Transcripción del audio (editable).
  const [texto, setTexto] = useState('')
  const textoRef = useRef('')
  // Informe ordenado con IA: se arma apenas se muestra la transcripción, no al descargar.
  const [informeIa, setInformeIa] = useState<InformeIa | null>(null)
  // Texto con el que se ordenó (para ofrecer volver a ordenar si se edita).
  const [textoOrdenado, setTextoOrdenado] = useState('')
  const [ordenandoIa, setOrdenandoIa] = useState(false)
  const [errorIa, setErrorIa] = useState<string | null>(null)
  // Cambia con cada informe nuevo, para que Finalizar informe parta desde él.
  const [versionIa, setVersionIa] = useState(0)
  const ordenandoRef = useRef<Promise<void> | null>(null)
  // Secciones del formato del informe descargable. No se muestran en pantalla:
  // las llenará el modelo a partir de la transcripción.
  const [secciones, setSecciones] = useState<SeccionesInforme>(seccionesVacias)
  const [tablas, setTablas] = useState<TablaEscala[]>([])
  const [ultimaTabla, setUltimaTabla] = useState<string | null>(null)
  // Texto reconocido que todavía no se muestra: aparece al presionar «Realizar transcripción».
  const pendienteRef = useRef('')
  const [hayPendiente, setHayPendiente] = useState(false)
  const [transcribiendo, setTranscribiendo] = useState(false)
  // Minutos del plan (null mientras carga o si no se pudo consultar).
  const [uso, setUso] = useState<ResumenUso | null>(null)
  const [audioUrl, setAudioUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copiado, setCopiado] = useState(false)

  const grabadora = useRef<MediaRecorder | null>(null)
  // Audio de la grabación que aún no se transcribe: se manda al servidor (Groq o Transcribe) al
  // presionar «Realizar transcripción». El reconocimiento del navegador queda solo como respaldo.
  const audioPendienteRef = useRef<Blob | null>(null)
  const audioListoRef = useRef<Promise<Blob | null> | null>(null)
  const cancelarRef = useRef<AbortController | null>(null)
  const reconocimiento = useRef<ReconocimientoVoz | null>(null)
  const estadoRef = useRef<Estado>('inactivo')
  // Frase que el navegador aún no confirma. Al detenerse se agrega al texto para no perderla.
  const parcialRef = useRef('')
  const segundosRef = useRef(0)
  // Se llama cuando el reconocimiento termina de entregar el texto (al detener).
  const alTerminarReconocimiento = useRef<(() => void) | null>(null)

  /** Guarda una frase reconocida; se mostrará al realizar la transcripción. */
  function dictar(frase: string) {
    pendienteRef.current = agregarFrase(pendienteRef.current, frase)
    setHayPendiente(true)
  }

  useEffect(() => {
    segundosRef.current = segundos
  }, [segundos])

  useEffect(() => {
    textoRef.current = texto
  }, [texto])

  useEffect(() => {
    let activo = true
    obtenerUso().then((u) => activo && setUso(u))
    return () => {
      activo = false
    }
  }, [])

  function cambiarEstado(nuevo: Estado) {
    estadoRef.current = nuevo
    setEstado(nuevo)
  }

  // Cronómetro mientras se graba.
  useEffect(() => {
    if (estado !== 'grabando') return
    const id = window.setInterval(() => setSegundos((s) => s + 1), 1000)
    return () => window.clearInterval(id)
  }, [estado])

  // Al llegar al límite del plan, la grabación se pausa.
  const restantes = uso?.segundosRestantes ?? null
  useEffect(() => {
    if (estado === 'grabando' && restantes !== null && segundos >= restantes) {
      pausar()
      setError('Llegaste al límite de minutos de tu plan. Presiona «Realizar transcripción» para ver el texto.')
    }
  }, [estado, segundos, restantes])

  // Al salir de la página apaga el micrófono y el reconocimiento.
  useEffect(() => {
    return () => {
      estadoRef.current = 'terminado'
      cancelarRef.current?.abort()
      reconocimiento.current?.stop()
      grabadora.current?.stream.getTracks().forEach((t) => t.stop())
    }
  }, [])

  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl)
    }
  }, [audioUrl])

  useEffect(() => {
    if (!copiado) return
    const id = window.setTimeout(() => setCopiado(false), 2000)
    return () => window.clearTimeout(id)
  }, [copiado])

  function escuchar() {
    if (!Reconocimiento) return
    const rec = new Reconocimiento()
    rec.lang = 'es-CL'
    rec.continuous = true
    rec.interimResults = true
    rec.onresult = (e) => {
      let enCurso = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]
        if (r.isFinal) dictar(r[0].transcript)
        else enCurso += r[0].transcript
      }
      parcialRef.current = enCurso
    }
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        setError('El navegador no permitió la transcripción en vivo. El audio se sigue grabando.')
      } else if (e.error === 'network') {
        setError(
          'La transcripción en vivo necesita conexión a internet y Chrome o Edge (en Brave u otros navegadores no funciona). El audio se sigue grabando.',
        )
      } else if (e.error === 'audio-capture') {
        setError('No se detecta el micrófono para transcribir. Revisa que esté conectado.')
      }
    }
    rec.onend = () => {
      // Si el navegador no alcanzó a confirmar la última frase, se agrega igual.
      const pendiente = parcialRef.current
      parcialRef.current = ''
      if (pendiente.trim()) dictar(pendiente)
      // El navegador corta el reconocimiento tras unos segundos de silencio: lo reanuda.
      if (estadoRef.current === 'grabando') {
        try {
          rec.start()
        } catch {
          // Ya estaba iniciado.
        }
        return
      }
      alTerminarReconocimiento.current?.()
      alTerminarReconocimiento.current = null
    }
    reconocimiento.current = rec
    rec.start()
  }

  async function iniciar() {
    setError(null)
    if (restantes !== null && restantes <= 0) {
      setError('Se acabaron los minutos de tu plan. Elige un plan con más horas para seguir transcribiendo.')
      return
    }
    if (pendienteRef.current.trim() || audioPendienteRef.current) {
      setError('Primero presiona «Realizar transcripción» para no perder la grabación anterior.')
      return
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setError('Tu navegador no permite grabar audio. Prueba con Chrome o Edge actualizados.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const partes: Blob[] = []
      const rec = new MediaRecorder(stream)
      rec.ondataavailable = (e) => {
        if (e.data.size) partes.push(e.data)
      }
      audioListoRef.current = new Promise((listo) => {
        rec.onstop = () => {
          stream.getTracks().forEach((t) => t.stop())
          const audio = partes.length ? new Blob(partes, { type: rec.mimeType || partes[0].type }) : null
          audioPendienteRef.current = audio
          if (audio) setAudioUrl(URL.createObjectURL(audio))
          listo(audio)
        }
      })
      grabadora.current = rec
      rec.start()
      setSegundos(0)
      setAudioUrl(null)
      cambiarEstado('grabando')
      // En teléfonos el reconocimiento del navegador compite con la grabación por el micrófono y
      // puede dejar el audio en silencio: ahí solo se graba y transcribe el servidor.
      if (!ES_MOVIL) escuchar()
    } catch {
      setError('No pudimos acceder al micrófono. Revisa los permisos del navegador.')
    }
  }

  function pausar() {
    grabadora.current?.pause()
    cambiarEstado('pausado')
    reconocimiento.current?.stop()
  }

  function reanudar() {
    grabadora.current?.resume()
    cambiarEstado('grabando')
    try {
      reconocimiento.current?.start()
    } catch {
      // Ya estaba iniciado.
    }
  }

  /** Detiene la grabación y espera a que el navegador entregue la última frase reconocida. */
  function finalizar(): Promise<void> {
    cambiarEstado('terminado')
    const rec = reconocimiento.current
    reconocimiento.current = null
    grabadora.current?.stop()
    grabadora.current = null
    if (!rec) return audioListoRef.current?.then(() => undefined) ?? Promise.resolve()
    const reconocido = new Promise<void>((listo) => {
      const tope = window.setTimeout(listo, 2000)
      alTerminarReconocimiento.current = () => {
        window.clearTimeout(tope)
        listo()
      }
      rec.stop()
    })
    return Promise.all([reconocido, audioListoRef.current]).then(() => undefined)
  }

  /** Transcribe en el servidor el audio grabado. null si no hay audio o si el servidor falló. */
  async function transcribirEnServidor(): Promise<string | null> {
    const audio = audioPendienteRef.current
    if (!audio?.size) return null
    cancelarRef.current?.abort()
    const control = new AbortController()
    cancelarRef.current = control
    try {
      const id = await transcribirArchivo(audio, undefined, { informe: false })
      const t = await esperarTranscripcion(id, control.signal)
      if (t.estado !== 'completada') return null
      return t.texto ?? ''
    } catch (err) {
      console.error('Transcripción en el servidor:', err instanceof ErrorTranscripcion ? err.message : err)
      return null
    }
  }

  /** Muestra el texto reconocido y descuenta la duración de la grabación de los minutos del plan. */
  async function realizarTranscripcion(): Promise<boolean> {
    setError(null)
    setTranscribiendo(true)
    try {
      if (estadoRef.current === 'grabando' || estadoRef.current === 'pausado') await finalizar()
      // Primero el servidor (Whisper en Groq o Transcribe); si falla, lo que reconoció el navegador.
      const delServidor = await transcribirEnServidor()
      const nuevo = delServidor?.trim() ? delServidor.trim() : pendienteRef.current
      if (!nuevo.trim()) {
        audioPendienteRef.current = null
        setError('No se detectó voz en la grabación, así que no se descontaron minutos. Revisa el micrófono e inténtalo de nuevo.')
        setHayPendiente(false)
        return false
      }
      setUso(await registrarUso(segundosRef.current))
      const previo = textoRef.current
      const completo = previo.trim() ? `${previo.trimEnd()}\n\n${nuevo}` : nuevo
      textoRef.current = completo
      setTexto(completo)
      void ordenar(completo)
      pendienteRef.current = ''
      audioPendienteRef.current = null
      setHayPendiente(false)
      return true
    } catch (err) {
      // El texto queda guardado para reintentar.
      setError(err instanceof ErrorUso ? err.message : 'No pudimos realizar la transcripción. Inténtalo de nuevo.')
      if (err instanceof ErrorUso && err.sinMinutos) setUso((u) => (u ? { ...u, segundosRestantes: 0 } : u))
      return false
    } finally {
      setTranscribiendo(false)
    }
  }

  /** Ordena con IA el texto de la consulta y lo muestra en la página (no bloquea la transcripción). */
  function ordenar(completo: string): Promise<void> {
    if (completo.trim().length < MIN_CARACTERES_IA) return Promise.resolve()
    setErrorIa(null)
    setOrdenandoIa(true)
    const tarea = ordenarConIa(completo, motivoRef.current)
      .then((inf) => {
        if (textoRef.current !== completo) return // llegó tarde: ya hay otro texto
        setInformeIa(inf)
        setTextoOrdenado(completo)
        setVersionIa((v) => v + 1)
      })
      .catch((err) => {
        if (textoRef.current !== completo) return
        setErrorIa(err instanceof ErrorApi ? err.message : 'No pudimos ordenar el informe con IA. La transcripción está disponible igual.')
      })
      .finally(() => {
        if (ordenandoRef.current === tarea) {
          ordenandoRef.current = null
          setOrdenandoIa(false)
        }
      })
    ordenandoRef.current = tarea
    return tarea
  }

  function nuevaConsulta() {
    textoRef.current = ''
    setInformeIa(null)
    setTextoOrdenado('')
    setErrorIa(null)
    setVersionIa(0)
    setMotivoLista('')
    setMotivoOtro('')
    setTexto('')
    setSecciones(seccionesVacias())
    setTablas([])
    parcialRef.current = ''
    pendienteRef.current = ''
    audioPendienteRef.current = null
    setHayPendiente(false)
    setAudioUrl(null)
    setSegundos(0)
    setError(null)
    setIdConsulta((n) => n + 1)
    setFolio(nuevoFolio())
    cambiarEstado('inactivo')
  }

  async function abrirFinalizar() {
    // Si queda audio sin transcribir, primero se transcribe para incluirlo en el informe.
    if (
      estadoRef.current === 'grabando' ||
      estadoRef.current === 'pausado' ||
      pendienteRef.current.trim() ||
      audioPendienteRef.current
    ) {
      const ok = await realizarTranscripcion()
      if (!ok && !textoRef.current.trim()) return
    }
    // Si el informe se está ordenando, se espera para descargarlo ya ordenado.
    if (ordenandoRef.current) await ordenandoRef.current
    setFinalizando(true)
  }

  function agregarTabla(escalaId: string) {
    const id = crypto.randomUUID()
    setTablas((lista) => [...lista, { id, escalaId, respuestas: {}, extras: [] }])
    setUltimaTabla(id)
  }

  async function copiar() {
    const tablasInforme = tablas.map(tablaParaInforme).filter((t): t is TablaInforme => t !== null)
    const bloques = bloquesInforme(motivo, secciones, texto, tablasInforme)
    const plano = informeEnTexto(bloques)
    try {
      // Con formato (las tablas se pegan como tablas en Word o fichas clínicas) y en texto plano.
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/plain': new Blob([plano], { type: 'text/plain' }),
            'text/html': new Blob([informeEnHtml(bloques)], { type: 'text/html' }),
          }),
        ])
      } else {
        await navigator.clipboard.writeText(plano)
      }
      setCopiado(true)
    } catch {
      setError('No pudimos copiar el texto. Selecciónalo y usa Ctrl + C.')
    }
  }

  const motivo = motivoLista === 'Otro' ? motivoOtro.trim() || 'Otro' : motivoLista
  const motivoRef = useRef(motivo)
  useEffect(() => {
    motivoRef.current = motivo
  }, [motivo])
  const textoCambio = Boolean(informeIa) && texto.trim() !== textoOrdenado.trim()
  const palabras = texto.trim() ? texto.trim().split(/\s+/).length : 0
  const hayInforme = Object.values(secciones).some((t) => t.trim())
  const activo = estado === 'grabando' || estado === 'pausado'
  const porTranscribir = activo || hayPendiente
  const vacio = !texto.trim() && !hayInforme && tablas.length === 0 && !porTranscribir

  return (
    <div className="privada-pagina consulta">
      <header className="privada-cabecera">
        <Link to="../transcribir" className="consulta-volver">
          ← Nueva transcripción
        </Link>
        <div className="consulta-titulo">
          <h1>Grabar consulta</h1>
          <Link to="../lugar" className="consulta-lugar" title="Cambiar lugar de trabajo">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12Z" />
              <circle cx="12" cy="9" r="2.5" />
            </svg>
            {lugar ? nombreLugar(lugar) : 'Elegir lugar de trabajo'}
          </Link>
        </div>
      </header>

      {error && (
        <div className="registro-alerta" role="alert">
          <p>{error}</p>
        </div>
      )}

      <section className="registro-tarjeta consulta-control" aria-label="Grabación y motivo de consulta">
        <div className="control-grabadora">
          <button
            type="button"
            className={`transcribir-microfono ${estado === 'grabando' ? 'grabando' : ''}`}
            onClick={estado === 'grabando' ? pausar : estado === 'pausado' ? reanudar : iniciar}
            aria-label={estado === 'grabando' ? 'Pausar' : estado === 'pausado' ? 'Reanudar' : 'Empezar a grabar'}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {estado === 'grabando' ? (
                <path d="M9 6v12M15 6v12" />
              ) : (
                <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3" />
              )}
            </svg>
          </button>
          <div className="grabadora-info">
            <p className="transcribir-tiempo" aria-live="polite">
              {duracion(segundos)}
            </p>
            <p className="consulta-estado">
              {
                {
                  inactivo: 'Presiona el micrófono para comenzar',
                  grabando: 'Grabando… presiona para pausar',
                  pausado: 'En pausa — presiona para continuar',
                  terminado: 'Grabación finalizada',
                }[estado]
              }
            </p>
          </div>
          {activo && (
            <button type="button" className="boton-volver control-detener" onClick={() => finalizar()}>
              Detener
            </button>
          )}
        </div>

        <div className="control-motivo">
          <label className="campo">
            <span className="campo-etiqueta">Motivo de consulta</span>
            <select value={motivoLista} onChange={(e) => setMotivoLista(e.target.value)}>
              <option value="">Selecciona el motivo…</option>
              {MOTIVOS_CONSULTA.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          {motivoLista === 'Otro' && (
            <label className="campo">
              <span className="sr-only">Especifica el motivo</span>
              <input
                type="text"
                value={motivoOtro}
                onChange={(e) => setMotivoOtro(e.target.value)}
                placeholder="Especifica el motivo"
                maxLength={120}
                autoFocus
              />
            </label>
          )}
        </div>

        <div className="control-acciones">
          {estado === 'terminado' && !porTranscribir && (
            <button type="button" className="boton-volver" onClick={nuevaConsulta}>
              Nueva consulta
            </button>
          )}
          {porTranscribir && (
            <button
              type="button"
              className="boton-registro"
              onClick={() => realizarTranscripcion()}
              disabled={transcribiendo || segundos === 0}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M4 6h16M4 10h16M4 14h10M4 18h7" />
              </svg>
              {transcribiendo ? 'Transcribiendo…' : 'Realizar transcripción'}
            </button>
          )}
          <button
            type="button"
            className={porTranscribir ? 'boton-volver' : 'boton-registro'}
            onClick={abrirFinalizar}
            disabled={vacio || transcribiendo}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 3h7l5 5v13H7zM14 3v5h5M10 15l2 2 4-4" />
            </svg>
            Finalizar informe
          </button>
        </div>

        {estado === 'inactivo' && !porTranscribir && (
          <p className="consulta-consejo control-extra">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M11 5 6 9H2v6h4l5 4V5Zm5.5 3.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" />
            </svg>
            Para una mejor transcripción, graba en un lugar silencioso, cierra puertas y ventanas, y habla claro y
            cerca del micrófono.
          </p>
        )}
        {uso && (
          <div className="consulta-minutos control-extra" aria-live="polite">
            <p>
              <strong>{minutosUsados(uso.segundosUsados)} min</strong> usados
              {uso.periodo === 'mes' ? ' este mes' : ''}
              {uso.segundosRestantes === null ? (
                <span> · Sin límite de minutos</span>
              ) : (
                <span>
                  {' '}
                  · quedan <strong>{minutosRestantes(uso.segundosRestantes)} min</strong> de{' '}
                  {minutosRestantes(uso.segundosIncluidos ?? 0)}
                </span>
              )}
              {porTranscribir && segundos > 0 && <span> · esta grabación: {duracion(segundos)}</span>}
            </p>
            {uso.segundosIncluidos !== null && (
              <div className="minutos-barra" aria-hidden="true">
                <span
                  style={{
                    width: `${Math.min(100, ((uso.segundosUsados + (porTranscribir ? segundos : 0)) / Math.max(1, uso.segundosIncluidos)) * 100)}%`,
                  }}
                />
              </div>
            )}
          </div>
        )}
        {estado === 'terminado' && audioUrl && <audio className="control-extra" controls src={audioUrl} />}
        {!Reconocimiento && (
          <p className="consulta-aviso control-extra">
            Tu navegador no transcribe en vivo. Usa Chrome o Edge, o escribe la nota a mano.
          </p>
        )}
      </section>

      <div className="consulta-grid">
        <section className="registro-tarjeta consulta-transcripcion" aria-labelledby="informe-titulo">
          <div className="consulta-barra">
            <h2 id="informe-titulo" className="perfil-subtitulo">
              Informe
            </h2>
            <span className="consulta-palabras">
              {palabras} {palabras === 1 ? 'palabra' : 'palabras'}
            </span>
            <button type="button" className="consulta-copiar" onClick={copiar} disabled={vacio}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {copiado ? <path d="m5 12 5 5L20 7" /> : <path d="M9 9h10v12H9zM5 15H4V3h12v1" />}
              </svg>
              {copiado ? 'Copiado' : 'Copiar texto'}
            </button>
          </div>

          <div className="consulta-cuerpo">
            {motivo && (
              <p className="informe-motivo">
                <span>Motivo de consulta</span>
                {motivo}
              </p>
            )}

            <div className="informe-seccion">
              <label className="informe-seccion-titulo" htmlFor="transcripcion">
                Transcripción
              </label>
              <textarea
                id="transcripcion"
                className="consulta-texto"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                placeholder={
                  !Reconocimiento
                    ? 'Escribe aquí la nota de la consulta.'
                    : porTranscribir
                      ? 'Grabando… El texto aparecerá aquí cuando presiones «Realizar transcripción».'
                      : 'Presiona el micrófono para dictar. Al terminar, presiona «Realizar transcripción» y el texto aparecerá aquí. Podrás editarlo.'
                }
              />
            </div>

            {(ordenandoIa || errorIa || informeIa) && (
              <div className="informe-seccion">
                <p className="informe-seccion-titulo">Informe ordenado</p>
                {ordenandoIa && (
                  <p className="transcribir-nota" aria-live="polite">
                    Ordenando el informe con IA… suele tardar unos segundos.
                  </p>
                )}
                {errorIa && !ordenandoIa && <p className="transcribir-nota">{errorIa}</p>}
                {informeIa && !ordenandoIa && (
                  <>
                    {textoCambio && (
                      <p className="transcribir-nota">
                        Editaste la transcripción.{' '}
                        <button type="button" className="boton-volver" onClick={() => void ordenar(texto)}>
                          Volver a ordenar
                        </button>
                      </p>
                    )}
                    <InformeTexto informe={informeIa} />
                  </>
                )}
              </div>
            )}

            {tablas.length > 0 ? (
              <div className="informe-tablas">
                <h3 className="informe-tablas-titulo">
                  Escalas clínicas <span>{tablas.length}</span>
                </h3>
                {tablas.map((t) => (
                  <TablaEscalaInforme
                    key={t.id}
                    tabla={t}
                    nueva={t.id === ultimaTabla}
                    alCambiar={(nueva) => setTablas((lista) => lista.map((x) => (x.id === t.id ? nueva : x)))}
                    alQuitar={() => setTablas((lista) => lista.filter((x) => x.id !== t.id))}
                  />
                ))}
              </div>
            ) : (
              <p className="consulta-pista">
                Elige una escala en el panel «Escalas clínicas»: se agregará aquí como tabla y podrás responderla
                directamente.
              </p>
            )}
          </div>
        </section>

        <aside className="registro-tarjeta consulta-escalas" aria-labelledby="escalas-titulo">
          <h2 id="escalas-titulo" className="perfil-subtitulo">
            Escalas clínicas
          </h2>
          <SelectorEscala alAgregar={agregarTabla} />
        </aside>
      </div>

      <FinalizarInforme
        key={`${idConsulta}-${versionIa}`}
        abierto={finalizando}
        alCerrar={() => setFinalizando(false)}
        perfil={perfil}
        lugar={lugar}
        recursos={recursos}
        motivo={motivo}
        secciones={secciones}
        transcripcion={texto}
        tablas={tablas}
        folio={folio}
        informeInicial={informeIa}
      />
    </div>
  )
}
