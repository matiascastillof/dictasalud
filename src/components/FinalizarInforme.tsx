import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import type { Lugar } from './LugarTrabajo'
import type { Perfil } from '../services/profesionales'
import type { RecursosInforme } from '../hooks/useRecursosInforme'
import { tablaParaInforme, type TablaEscala, type TablaInforme } from '../utils/informe'
import type { SeccionesInforme } from '../data/plantillaInforme'
import { armarInforme, descargarPdf, descargarWord } from '../utils/documento'
import { ErrorApi } from '../services/api'
import { MAX_CARACTERES_IA, MIN_CARACTERES_IA, ordenarConIa, type InformeIa, type PalabraDudosa } from '../services/informeIa'
import { TITULOS_IA, aplicarCorreccion, seccionesDesdeIa, type SeccionesIa } from '../utils/informeIa'

type Duda = PalabraDudosa & {
  estado: 'pendiente' | 'aceptada' | 'corregida'
  correccion: string
  editando: boolean
  /** Aviso cuando la corrección no se pudo aplicar sola. */
  aviso?: string
}

const ORDEN_IA: (keyof SeccionesIa)[] = [
  'diagnostico',
  'indicaciones',
  'hallazgos',
  'motivo',
  'examenFisico',
  'examenes',
  'antecedentes',
]

type Props = {
  abierto: boolean
  alCerrar: () => void
  perfil: Perfil
  lugar: Lugar | null
  recursos: RecursosInforme
  motivo: string
  secciones: SeccionesInforme
  transcripcion: string
  tablas: TablaEscala[]
  /** Folio de la consulta (el mismo en cada descarga). */
  folio: string
  /** Informe ya ordenado por el servidor (audios subidos): se muestra sin presionar «Ordenar con IA». */
  informeInicial?: InformeIa | null
}

const dudasDesde = (inf: InformeIa): Duda[] =>
  inf.palabras_dudosas.map((d) => ({ ...d, estado: 'pendiente', correccion: d.propuesto, editando: false }))

/** Diagnóstico opcional y descarga del informe en PDF o Word. */
export default function FinalizarInforme(props: Props) {
  const { abierto, alCerrar, perfil, lugar, recursos, motivo, secciones, transcripcion, tablas, folio, informeInicial } = props
  const { logoLugar, firma, esCirujano } = recursos
  const dialogo = useRef<HTMLDialogElement>(null)
  const [diagnostico, setDiagnostico] = useState('')
  const [generando, setGenerando] = useState<'pdf' | 'word' | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Informe ordenado con IA (null = se descarga como siempre) y sus palabras dudosas por revisar.
  const [ia, setIa] = useState<SeccionesIa | null>(() => (informeInicial ? seccionesDesdeIa(informeInicial, motivo) : null))
  const [dudas, setDudas] = useState<Duda[]>(() => (informeInicial ? dudasDesde(informeInicial) : []))
  const [ordenando, setOrdenando] = useState(false)
  const [errorIa, setErrorIa] = useState<string | null>(null)

  useEffect(() => {
    const d = dialogo.current
    if (!d) return
    if (abierto && !d.open) d.showModal()
    else if (!abierto && d.open) d.close()
  }, [abierto])

  const pendientesAltas = ia ? dudas.filter((d) => d.riesgo === 'alto' && d.estado === 'pendiente').length : 0
  const deshabilitado = generando !== null || recursos.cargando || ordenando || pendientesAltas > 0
  const largoDictado = transcripcion.trim().length
  const puedeOrdenar = largoDictado >= MIN_CARACTERES_IA && largoDictado <= MAX_CARACTERES_IA

  async function ordenar() {
    setErrorIa(null)
    setOrdenando(true)
    try {
      const inf = await ordenarConIa(transcripcion, motivo)
      setIa(seccionesDesdeIa(inf, motivo))
      setDudas(dudasDesde(inf))
    } catch (err) {
      setErrorIa(err instanceof ErrorApi ? err.message : 'No pudimos ordenar el informe con IA. Puedes descargarlo igual.')
    } finally {
      setOrdenando(false)
    }
  }

  function quitarIa() {
    setIa(null)
    setDudas([])
    setErrorIa(null)
  }

  function cambiarDuda(i: number, cambios: Partial<Duda>) {
    setDudas((lista) => lista.map((d, j) => (j === i ? { ...d, ...cambios } : d)))
  }

  function corregirDuda(i: number) {
    const d = dudas[i]
    const correccion = d.correccion.trim()
    if (!correccion || !ia) return
    if (correccion === d.propuesto.trim()) {
      cambiarDuda(i, { estado: 'aceptada', editando: false, aviso: undefined })
      return
    }
    const r = aplicarCorreccion(ia, d.propuesto, correccion)
    if (r.veces !== 1) {
      cambiarDuda(i, {
        editando: false,
        aviso:
          r.veces === 0
            ? `No encontramos «${d.propuesto}» en el informe: corrígelo directo en la sección y luego presiona Aceptar.`
            : `«${d.propuesto}» aparece ${r.veces} veces: corrígelo directo en la sección que corresponda y luego presiona Aceptar.`,
      })
      return
    }
    setIa(r.secciones)
    cambiarDuda(i, { estado: 'corregida', editando: false, propuesto: correccion, aviso: undefined })
  }
  const tablasInforme = tablas.map(tablaParaInforme).filter((t): t is TablaInforme => t !== null)
  const incompletas = tablasInforme.filter((t) => t.interpretacion === 'Escala incompleta').length

  async function generar(formato: 'pdf' | 'word') {
    setError(null)
    setGenerando(formato)
    const datos = armarInforme({
      perfil,
      lugar,
      logo: logoLugar?.imagen ?? null,
      firma: firma ?? null,
      motivo,
      secciones,
      transcripcion,
      tablas,
      diagnostico,
      folio,
      ia,
    })
    try {
      if (formato === 'pdf') await descargarPdf(datos)
      else await descargarWord(datos)
    } catch (err) {
      console.error('Informe:', err)
      setError('No pudimos generar el informe. Inténtalo nuevamente.')
    } finally {
      setGenerando(null)
    }
  }

  function alEnviar(e: FormEvent) {
    e.preventDefault()
    void generar('pdf')
  }

  return (
    <dialog ref={dialogo} className="finalizar" onClose={alCerrar} aria-labelledby="finalizar-titulo">
      <form onSubmit={alEnviar} noValidate>
        <header className="finalizar-cabecera">
          <h2 id="finalizar-titulo">Finalizar informe</h2>
          <button type="button" className="escala-quitar" aria-label="Cerrar" onClick={alCerrar}>
            ×
          </button>
        </header>

        <div className="finalizar-cuerpo">
          <ul className="finalizar-resumen">
            <li className={motivo ? 'ok' : 'falta'}>{motivo ? `Motivo: ${motivo}` : 'Sin motivo de consulta'}</li>
            <li className={lugar ? 'ok' : 'falta'}>
              {lugar ? (
                <>Lugar: {lugar.tipo === 'centro' ? lugar.centro.nombre : lugar.nombre}</>
              ) : (
                <>
                  Sin lugar de trabajo. <Link to="../lugar" target="_blank">Elegir lugar</Link>
                </>
              )}
            </li>
            {lugar && (
              <li className={logoLugar ? 'ok' : 'cargando'}>
                {logoLugar === undefined
                  ? 'Cargando logo…'
                  : logoLugar?.origen === 'red'
                    ? `Logo: ${logoLugar.red}`
                    : logoLugar?.origen === 'propio'
                      ? 'Con tu logo del lugar'
                      : 'Logo con iniciales del lugar'}
              </li>
            )}
            {esCirujano && (
              <li className={firma ? 'ok' : firma === undefined ? 'cargando' : 'falta'}>
                {firma === undefined ? (
                  'Cargando tu firma…'
                ) : firma ? (
                  'Con tu firma digital'
                ) : (
                  <>
                    Sin firma guardada. <Link to="../perfil" target="_blank">Agregar firma</Link>
                  </>
                )}
              </li>
            )}
            <li className={incompletas ? 'falta' : 'ok'}>
              {tablasInforme.length === 0
                ? 'Sin escalas clínicas'
                : `${tablasInforme.length} ${tablasInforme.length === 1 ? 'escala' : 'escalas'}${
                    incompletas ? ` (${incompletas} incompleta${incompletas === 1 ? '' : 's'})` : ''
                  }`}
            </li>
          </ul>

          <section className="finalizar-ia" aria-labelledby="finalizar-ia-titulo">
            <div className="finalizar-ia-barra">
              <div>
                <h3 id="finalizar-ia-titulo">Ordenar con IA</h3>
                <p>
                  {ia
                    ? 'Revisa y edita cada sección. Así queda el informe que se descarga.'
                    : 'Corrige el dictado y lo ordena por secciones: diagnóstico, indicaciones, hallazgos, examen físico, exámenes y antecedentes.'}
                </p>
              </div>
              {ia ? (
                <button type="button" className="boton-volver" onClick={quitarIa} disabled={ordenando}>
                  Descartar orden
                </button>
              ) : (
                <button
                  type="button"
                  className="boton-registro"
                  onClick={() => void ordenar()}
                  disabled={ordenando || !puedeOrdenar}
                  title={!puedeOrdenar ? 'Necesita un dictado de entre 20 y 30.000 caracteres.' : undefined}
                >
                  {ordenando ? 'Ordenando…' : 'Ordenar con IA'}
                </button>
              )}
            </div>
            {ordenando && (
              <p className="finalizar-ia-nota" aria-live="polite">
                Ordenando el dictado… suele tardar menos de 15 segundos.
              </p>
            )}
            {errorIa && (
              <div className="registro-alerta" role="alert">
                <p>{errorIa}</p>
              </div>
            )}

            {ia && dudas.length > 0 && (
              <div className="finalizar-dudas">
                <h4>
                  Palabras dudosas{' '}
                  {pendientesAltas > 0 && (
                    <span className="finalizar-dudas-pendientes">
                      {pendientesAltas} de riesgo alto por revisar: la descarga se habilita al revisarlas
                    </span>
                  )}
                </h4>
                <ul>
                  {dudas.map((d, i) => (
                    <li key={i} className={`duda duda-${d.riesgo} duda-${d.estado}`}>
                      <div className="duda-texto">
                        <span className="duda-riesgo">{d.riesgo === 'alto' ? 'Riesgo alto' : 'Riesgo bajo'}</span>
                        <span>
                          Se oyó <q>{d.transcrito}</q> → se escribió <strong>{d.propuesto}</strong>
                        </span>
                        {d.motivo && <small>{d.motivo}</small>}
                        {d.aviso && d.estado === 'pendiente' && <small className="duda-aviso">{d.aviso}</small>}
                      </div>
                      {d.editando ? (
                        <div className="duda-acciones">
                          <label className="sr-only" htmlFor={`duda-${i}`}>
                            Corrección
                          </label>
                          <input
                            id={`duda-${i}`}
                            type="text"
                            value={d.correccion}
                            onChange={(e) => cambiarDuda(i, { correccion: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault()
                                corregirDuda(i)
                              }
                            }}
                            autoFocus
                          />
                          <button type="button" className="boton-registro" onClick={() => corregirDuda(i)}>
                            Aplicar
                          </button>
                        </div>
                      ) : d.estado === 'pendiente' ? (
                        <div className="duda-acciones">
                          <button type="button" className="boton-volver" onClick={() => cambiarDuda(i, { editando: true })}>
                            Corregir
                          </button>
                          <button type="button" className="boton-registro" onClick={() => cambiarDuda(i, { estado: 'aceptada', aviso: undefined })}>
                            Aceptar
                          </button>
                        </div>
                      ) : (
                        <div className="duda-acciones">
                          <span className="duda-hecha">{d.estado === 'aceptada' ? 'Aceptada' : 'Corregida'}</span>
                          <button
                            type="button"
                            className="duda-deshacer"
                            onClick={() => cambiarDuda(i, { estado: 'pendiente' })}
                          >
                            Volver a revisar
                          </button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {ia && (
              <div className="finalizar-campos">
                {ORDEN_IA.map((k) => (
                  <label key={k} className="campo finalizar-ancho">
                    <span className="campo-etiqueta">{TITULOS_IA[k]}</span>
                    <textarea
                      rows={k === 'motivo' || k === 'diagnostico' ? 2 : 4}
                      value={ia[k]}
                      onChange={(e) => setIa((s) => (s ? { ...s, [k]: e.target.value } : s))}
                      placeholder="(no se dictó)"
                    />
                  </label>
                ))}
              </div>
            )}
          </section>

          {!ia && (
            <fieldset className="finalizar-grupo">
              <legend>Diagnóstico (opcional)</legend>
              <div className="finalizar-campos">
                <label className="campo finalizar-ancho">
                  <span className="sr-only">Diagnóstico</span>
                  <textarea rows={2} value={diagnostico} onChange={(e) => setDiagnostico(e.target.value)} />
                </label>
              </div>
            </fieldset>
          )}

          {error && (
            <div className="registro-alerta" role="alert">
              <p>{error}</p>
            </div>
          )}
        </div>

        <footer className="finalizar-acciones">
          <button type="button" className="boton-volver" onClick={alCerrar}>
            Volver
          </button>
          <button
            type="button"
            className="boton-volver"
            disabled={deshabilitado}
            onClick={() => void generar('word')}
          >
            {generando === 'word' ? 'Generando…' : 'Descargar Word'}
          </button>
          <button type="submit" className="boton-registro" disabled={deshabilitado}>
            {generando === 'pdf' ? 'Abriendo…' : 'Descargar PDF'}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
