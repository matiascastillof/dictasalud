import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import type { Lugar } from './LugarTrabajo'
import type { Perfil } from '../services/profesionales'
import type { RecursosInforme } from '../hooks/useRecursosInforme'
import { tablaParaInforme, type TablaEscala, type TablaInforme } from '../utils/informe'
import type { SeccionesInforme } from '../data/plantillaInforme'
import { armarInforme, descargarPdf, descargarWord } from '../utils/documento'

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
}

/** Diagnóstico opcional y descarga del informe en PDF o Word. */
export default function FinalizarInforme(props: Props) {
  const { abierto, alCerrar, perfil, lugar, recursos, motivo, secciones, transcripcion, tablas, folio } = props
  const { logoLugar, firma, esCirujano } = recursos
  const dialogo = useRef<HTMLDialogElement>(null)
  const [diagnostico, setDiagnostico] = useState('')
  const [generando, setGenerando] = useState<'pdf' | 'word' | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const d = dialogo.current
    if (!d) return
    if (abierto && !d.open) d.showModal()
    else if (!abierto && d.open) d.close()
  }, [abierto])

  const deshabilitado = generando !== null || recursos.cargando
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

          <fieldset className="finalizar-grupo">
            <legend>Diagnóstico (opcional)</legend>
            <div className="finalizar-campos">
              <label className="campo finalizar-ancho">
                <span className="sr-only">Diagnóstico</span>
                <textarea rows={2} value={diagnostico} onChange={(e) => setDiagnostico(e.target.value)} />
              </label>
            </div>
          </fieldset>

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
