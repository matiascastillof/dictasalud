import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import '../css/Consulta.css'
import { useAreaPrivada } from '../hooks/useAreaPrivada'
import { nombreLugar } from '../utils/lugar'
import SelectorEscala from '../components/SelectorEscala'
import TablaEscalaInforme from '../components/TablaEscala'
import FinalizarInforme from '../components/FinalizarInforme'
import DatosPaciente from '../components/DatosPaciente'
import { useRecursosInforme } from '../hooks/useRecursosInforme'
import { armarInforme, descargarWord, nuevoFolio, type DatosInforme, type FichaPaciente } from '../utils/documento'
import InformesAnteriores from '../components/InformesAnteriores'
import { usePacienteGuardado } from '../hooks/usePacienteGuardado'
import { ErrorPacientes, guardarInforme } from '../services/pacientes'
import { formatearRut } from '../utils/rut'
import { SIN_ALERGIAS } from '../data/motivos'
import {
  informeEnHtml,
  informeEnTexto,
  tablaParaInforme,
  type TablaEscala,
  type TablaInforme,
} from '../utils/informe'

type Estado = 'inactivo' | 'grabando' | 'pausado' | 'terminado'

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
  // Datos del paciente: se piden al empezar cada consulta.
  const [ficha, setFicha] = useState<FichaPaciente | null>(null)
  const [pidiendoPaciente, setPidiendoPaciente] = useState(true)
  const [descargando, setDescargando] = useState(false)
  // Cambia con cada consulta nueva, para empezar el informe final desde cero.
  const [idConsulta, setIdConsulta] = useState(0)
  // Folio de la consulta: se mantiene en cada descarga para no duplicar el informe guardado.
  const [folio, setFolio] = useState(() => nuevoFolio())
  const [guardado, setGuardado] = useState<'guardando' | 'ok' | null>(null)
  const { busqueda, recargar } = usePacienteGuardado(ficha?.rut ?? '')
  const [estado, setEstado] = useState<Estado>('inactivo')
  const [segundos, setSegundos] = useState(0)
  const [texto, setTexto] = useState('')
  const [tablas, setTablas] = useState<TablaEscala[]>([])
  const [ultimaTabla, setUltimaTabla] = useState<string | null>(null)
  const [parcial, setParcial] = useState('')
  const [audioUrl, setAudioUrl] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copiado, setCopiado] = useState(false)

  const grabadora = useRef<MediaRecorder | null>(null)
  const reconocimiento = useRef<ReconocimientoVoz | null>(null)
  const estadoRef = useRef<Estado>('inactivo')
  // Frase que el navegador aún no confirma. Al detenerse se agrega al texto para no perderla.
  const parcialRef = useRef('')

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

  // Al salir de la página apaga el micrófono y el reconocimiento.
  useEffect(() => {
    return () => {
      estadoRef.current = 'terminado'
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
        if (r.isFinal) setTexto((t) => agregarFrase(t, r[0].transcript))
        else enCurso += r[0].transcript
      }
      parcialRef.current = enCurso
      setParcial(enCurso)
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
      if (pendiente.trim()) setTexto((t) => agregarFrase(t, pendiente))
      setParcial('')
      // El navegador corta el reconocimiento tras unos segundos de silencio: lo reanuda.
      if (estadoRef.current === 'grabando') {
        try {
          rec.start()
        } catch {
          // Ya estaba iniciado.
        }
      }
    }
    reconocimiento.current = rec
    rec.start()
  }

  async function iniciar() {
    setError(null)
    if (!ficha) {
      setPidiendoPaciente(true)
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
      rec.ondataavailable = (e) => partes.push(e.data)
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop())
        setAudioUrl(URL.createObjectURL(new Blob(partes, { type: rec.mimeType })))
      }
      grabadora.current = rec
      rec.start()
      setSegundos(0)
      setAudioUrl(null)
      cambiarEstado('grabando')
      escuchar()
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

  function finalizar() {
    cambiarEstado('terminado')
    reconocimiento.current?.stop()
    reconocimiento.current = null
    grabadora.current?.stop()
    grabadora.current = null
  }

  function nuevaConsulta() {
    setTexto('')
    setTablas([])
    parcialRef.current = ''
    setParcial('')
    setAudioUrl(null)
    setSegundos(0)
    setError(null)
    setFicha(null)
    setPidiendoPaciente(true)
    setIdConsulta((n) => n + 1)
    setFolio(nuevoFolio())
    setGuardado(null)
    cambiarEstado('inactivo')
  }

  function abrirFinalizar() {
    // Si aún se está grabando, termina la grabación antes de armar el informe.
    if (estadoRef.current === 'grabando' || estadoRef.current === 'pausado') finalizar()
    if (!ficha) setPidiendoPaciente(true)
    else setFinalizando(true)
  }

  /**
   * Guarda el informe en el historial del paciente. Si falla, la descarga ya se hizo:
   * solo se avisa, sin bloquear al profesional.
   */
  async function guardarEnHistorial(datos: DatosInforme) {
    setGuardado('guardando')
    try {
      await guardarInforme(datos)
      setGuardado('ok')
      recargar()
    } catch (err) {
      setGuardado(null)
      setError(err instanceof ErrorPacientes ? err.message : 'No pudimos guardar el informe en el historial.')
    }
  }

  /** Termina la consulta y descarga el informe en Word. */
  async function finalizarConsulta() {
    if (!ficha) {
      setPidiendoPaciente(true)
      return
    }
    setError(null)
    setDescargando(true)
    const datos = armarInforme({
      perfil,
      lugar,
      logo: recursos.logoLugar?.imagen ?? null,
      firma: recursos.firma ?? null,
      ficha,
      texto,
      tablas,
      folio,
    })
    try {
      await descargarWord(datos)
      void guardarEnHistorial(datos)
    } catch (err) {
      console.error('Informe:', err)
      setError('No pudimos generar el Word. Inténtalo nuevamente.')
    } finally {
      setDescargando(false)
    }
  }

  function agregarTabla(escalaId: string) {
    const id = crypto.randomUUID()
    setTablas((lista) => [...lista, { id, escalaId, respuestas: {}, extras: [] }])
    setUltimaTabla(id)
  }

  async function copiar() {
    const tablasInforme = tablas.map(tablaParaInforme).filter((t): t is TablaInforme => t !== null)
    const plano = informeEnTexto(texto, tablasInforme)
    try {
      // Con formato (las tablas se pegan como tablas en Word o fichas clínicas) y en texto plano.
      if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
        await navigator.clipboard.write([
          new ClipboardItem({
            'text/plain': new Blob([plano], { type: 'text/plain' }),
            'text/html': new Blob([informeEnHtml(texto, tablasInforme)], { type: 'text/html' }),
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

  const palabras = texto.trim() ? texto.trim().split(/\s+/).length : 0
  const activo = estado === 'grabando' || estado === 'pausado'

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

      <div className="consulta-grid">
        <div className="consulta-columna">
          <section className="registro-tarjeta consulta-paciente" aria-label="Paciente">
            {ficha ? (
              <>
                <div className="consulta-paciente-cabecera">
                  <div>
                    <h2 className="perfil-subtitulo">{ficha.nombre}</h2>
                    <p className="consulta-paciente-detalle">
                      {[
                        ficha.rut && formatearRut(ficha.rut),
                        ficha.nacimiento && ficha.nacimiento.split('-').reverse().join('/'),
                        ficha.sexo,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                  <button type="button" className="editar" onClick={() => setPidiendoPaciente(true)}>
                    Editar
                  </button>
                </div>
                <dl className="consulta-paciente-datos">
                  <div>
                    <dt>Motivo</dt>
                    <dd>{ficha.motivo}</dd>
                  </div>
                  <div className={ficha.alergias && ficha.alergias !== SIN_ALERGIAS ? 'alerta' : ''}>
                    <dt>Alergias</dt>
                    <dd>{ficha.alergias || 'No registradas'}</dd>
                  </div>
                </dl>
              </>
            ) : (
              <div className="consulta-paciente-vacio">
                <p>Ingresa los datos del paciente para comenzar la consulta.</p>
                <button type="button" className="boton-registro" onClick={() => setPidiendoPaciente(true)}>
                  Ingresar datos del paciente
                </button>
              </div>
            )}
          </section>

          {ficha && (
            <section className="registro-tarjeta consulta-anteriores" aria-labelledby="anteriores-titulo">
              <h2 id="anteriores-titulo" className="perfil-subtitulo">
                Informes anteriores
              </h2>
              {busqueda.estado === 'buscando' || busqueda.estado === 'sin-rut' ? (
                <p className="anteriores-vacio">Buscando informes del paciente…</p>
              ) : busqueda.estado === 'error' ? (
                <p className="anteriores-vacio error">{busqueda.mensaje}</p>
              ) : (
                <InformesAnteriores
                  informes={busqueda.estado === 'encontrado' ? busqueda.paciente.informes : []}
                  folioActual={folio}
                />
              )}
              {guardado && (
                <p className="anteriores-guardado" role="status">
                  {guardado === 'guardando' ? 'Guardando el informe en el historial…' : '✓ Informe de esta consulta guardado en el historial del paciente.'}
                </p>
              )}
            </section>
          )}

          <section className="registro-tarjeta consulta-grabadora" aria-label="Grabación">
            <div className="grabadora-fila">
              <button
                type="button"
                className={`transcribir-microfono ${estado === 'grabando' ? 'grabando' : ''}`}
                onClick={estado === 'grabando' ? pausar : estado === 'pausado' ? reanudar : iniciar}
                aria-label={
                  estado === 'grabando' ? 'Pausar' : estado === 'pausado' ? 'Reanudar' : 'Empezar a grabar'
                }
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
            </div>

            {activo && (
              <button type="button" className="boton-registro consulta-finalizar" onClick={finalizar}>
                Detener grabación
              </button>
            )}
            {estado === 'terminado' && (
              <>
                {audioUrl && <audio controls src={audioUrl} />}
                <div className="grabadora-acciones">
                  <button type="button" className="boton-volver" onClick={nuevaConsulta}>
                    Nueva consulta
                  </button>
                  <button
                    type="button"
                    className="boton-registro"
                    onClick={finalizarConsulta}
                    disabled={descargando || recursos.cargando}
                  >
                    {descargando ? 'Generando Word…' : recursos.cargando ? 'Preparando…' : 'Finalizar consulta'}
                  </button>
                </div>
              </>
            )}
            {!Reconocimiento && (
              <p className="consulta-aviso">
                Tu navegador no transcribe en vivo. Usa Chrome o Edge, o escribe la nota a mano.
              </p>
            )}
          </section>

          <section className="registro-tarjeta">
            <h2 className="perfil-subtitulo">Escalas clínicas</h2>
            <SelectorEscala alAgregar={agregarTabla} />
          </section>
        </div>

        <section className="registro-tarjeta consulta-transcripcion">
          <div className="consulta-barra">
            <h2 className="perfil-subtitulo">Informe</h2>
            <span className="consulta-palabras">
              {palabras} {palabras === 1 ? 'palabra' : 'palabras'}
            </span>
            <button
              type="button"
              className="consulta-copiar"
              onClick={copiar}
              disabled={!texto.trim() && tablas.length === 0}
            >
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {copiado ? (
                  <path d="m5 12 5 5L20 7" />
                ) : (
                  <path d="M9 9h10v12H9zM5 15H4V3h12v1" />
                )}
              </svg>
              {copiado ? 'Copiado' : 'Copiar texto'}
            </button>
          </div>

          <div className={`consulta-cuerpo ${tablas.length === 0 ? 'sin-tablas' : ''}`}>
            <label className="sr-only" htmlFor="transcripcion">
              Transcripción editable
            </label>
            <textarea
              id="transcripcion"
              className="consulta-texto"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder={
                !Reconocimiento
                  ? 'Escribe aquí la nota de la consulta.'
                  : estado === 'terminado'
                    ? 'No se alcanzó a transcribir texto de la grabación. Puedes escribir aquí la nota de la consulta.'
                    : 'Aquí aparecerá la transcripción mientras grabas. Puedes editar el texto en cualquier momento.'
              }
            />
            {parcial && (
              <p className="consulta-parcial" aria-live="polite">
                {parcial}
              </p>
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
                Elige una escala clínica en el panel izquierdo: se agregará aquí como tabla y podrás responderla
                directamente.
              </p>
            )}

            <div className="consulta-finalizar-informe">
              <button
                type="button"
                className="boton-registro"
                onClick={abrirFinalizar}
                disabled={!texto.trim() && tablas.length === 0}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M7 3h7l5 5v13H7zM14 3v5h5M10 15l2 2 4-4" />
                </svg>
                Finalizar informe
              </button>
              <span>Genera el informe en PDF o Word con los datos del paciente.</span>
            </div>
          </div>
        </section>
      </div>

      {pidiendoPaciente && (
        <DatosPaciente
          abierto
          inicial={ficha}
          alGuardar={(nueva) => {
            setFicha(nueva)
            setPidiendoPaciente(false)
          }}
          alCerrar={() => setPidiendoPaciente(false)}
        />
      )}

      {ficha && (
        <FinalizarInforme
          key={idConsulta}
          abierto={finalizando}
          alCerrar={() => setFinalizando(false)}
          alEditarPaciente={() => {
            setFinalizando(false)
            setPidiendoPaciente(true)
          }}
          perfil={perfil}
          lugar={lugar}
          recursos={recursos}
          ficha={ficha}
          texto={texto}
          tablas={tablas}
          folio={folio}
          alDescargar={(datos) => void guardarEnHistorial(datos)}
        />
      )}
    </div>
  )
}
