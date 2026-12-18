import { useEffect, useState, type ReactNode } from 'react'
import type { InformeIa } from '../services/informeIa'
import { esperarInforme, type EstadoInformeAudio } from '../services/transcripciones'

type Props = {
  id: string
  estado: EstadoInformeAudio | null | undefined
  informe: InformeIa | null | undefined
}

const AVISOS: Partial<Record<EstadoInformeAudio, string>> = {
  fallido: 'No pudimos ordenar este audio con IA. El texto transcrito está disponible abajo.',
  omitido: 'Este audio no se ordenó con IA (texto muy corto o se alcanzó el máximo diario). El texto transcrito está disponible abajo.',
}

type Seccion = { titulo: string; texto: string[]; contenido: ReactNode }

const limpio = (s: string) => s.trim()
const RIESGO = { alto: 'Alto', bajo: 'Bajo' } as const

function indicacion(i: InformeIa['indicaciones'][number]) {
  const detalle = i.detalle || [i.farmaco, i.dosis, i.via, i.frecuencia].filter(Boolean).join(' ')
  return i.tipo === 'suspender' && !/suspend/i.test(detalle) ? `Suspender: ${detalle}` : detalle
}

/** Arma las secciones del informe en el orden del informe de prueba con Haiku 4.5 (sin emojis). */
function seccionesInforme(inf: InformeIa): Seccion[] {
  const s: Seccion[] = []
  const diagnosticos = inf.diagnosticos.map(limpio).filter(Boolean)
  const indicaciones = inf.indicaciones.map(indicacion).map(limpio).filter(Boolean)
  if (diagnosticos.length || indicaciones.length) {
    s.push({
      titulo: 'Diagnóstico e indicaciones',
      texto: [
        ...(diagnosticos.length ? ['Diagnóstico', ...diagnosticos.map((d) => `- ${d}`)] : []),
        ...(indicaciones.length ? ['Indicaciones', ...indicaciones.map((d) => `- ${d}`)] : []),
      ],
      contenido: (
        <>
          {diagnosticos.length > 0 && (
            <>
              <p className="informe-audio-sub">Diagnóstico</p>
              <ul>{diagnosticos.map((d, i) => <li key={i}>{d}</li>)}</ul>
            </>
          )}
          {indicaciones.length > 0 && (
            <>
              <p className="informe-audio-sub">Indicaciones</p>
              <ul>{indicaciones.map((d, i) => <li key={i}>{d}</li>)}</ul>
            </>
          )}
        </>
      ),
    })
  }

  const alertas = inf.alertas.filter((a) => a.texto.trim())
  if (alertas.length) {
    const linea = (a: (typeof alertas)[number]) => `${a.nivel === 'alta' ? 'Alta' : 'Media'}: ${a.texto.trim()}`
    s.push({
      titulo: 'Alertas',
      texto: alertas.map((a) => `- ${linea(a)}`),
      contenido: <ul>{alertas.map((a, i) => <li key={i}>{linea(a)}</li>)}</ul>,
    })
  }

  if (inf.motivo_consulta.trim()) {
    s.push({ titulo: 'Motivo de consulta', texto: [inf.motivo_consulta.trim()], contenido: <p>{inf.motivo_consulta.trim()}</p> })
  }

  const signos = inf.signos_vitales.filter((v) => v.nombre.trim() && v.valor.trim())
  const examen = inf.examen_fisico.map(limpio).filter(Boolean)
  if (signos.length || examen.length) {
    s.push({
      titulo: 'Examen físico y signos vitales',
      texto: [...signos.map((v) => `- ${v.nombre}: ${v.valor}`), ...examen.map((e) => `- ${e}`)],
      contenido: (
        <>
          {signos.length > 0 && (
            <table>
              <thead><tr><th>Signo</th><th>Valor</th></tr></thead>
              <tbody>{signos.map((v, i) => <tr key={i}><td>{v.nombre}</td><td>{v.valor}</td></tr>)}</tbody>
            </table>
          )}
          {examen.length > 0 && <ul>{examen.map((e, i) => <li key={i}>{e}</li>)}</ul>}
        </>
      ),
    })
  }

  const examenes = inf.examenes.filter((e) => e.nombre.trim())
  if (examenes.length) {
    const fuera = (e: (typeof examenes)[number]) => (e.fuera_de_rango ? 'Fuera de rango' : '')
    s.push({
      titulo: 'Exámenes y laboratorio',
      texto: examenes.map((e) => `- ${e.nombre}: ${e.resultado}${e.fuera_de_rango ? ' (fuera de rango)' : ''}`),
      contenido: (
        <table>
          <thead><tr><th>Examen</th><th>Resultado</th><th /></tr></thead>
          <tbody>
            {examenes.map((e, i) => (
              <tr key={i}><td>{e.nombre}</td><td>{e.resultado}</td><td>{fuera(e)}</td></tr>
            ))}
          </tbody>
        </table>
      ),
    })
  }

  const antecedentes = inf.antecedentes.map(limpio).filter(Boolean)
  if (antecedentes.length) {
    s.push({
      titulo: 'Antecedentes',
      texto: antecedentes.map((a) => `- ${a}`),
      contenido: <ul>{antecedentes.map((a, i) => <li key={i}>{a}</li>)}</ul>,
    })
  }

  const dudas = inf.palabras_dudosas.filter((d) => d.transcrito.trim() || d.propuesto.trim())
  if (dudas.length) {
    s.push({
      titulo: 'Palabras dudosas para revisar',
      texto: dudas.map((d) => `- «${d.transcrito}» → «${d.propuesto}» (riesgo ${d.riesgo}): ${d.motivo}`),
      contenido: (
        <table>
          <thead><tr><th>Transcrito</th><th>Propuesto</th><th>Riesgo</th><th>Motivo</th></tr></thead>
          <tbody>
            {dudas.map((d, i) => (
              <tr key={i} className={d.riesgo === 'alto' ? 'informe-audio-alto' : undefined}>
                <td>{d.transcrito}</td><td>{d.propuesto}</td><td>{RIESGO[d.riesgo]}</td><td>{d.motivo}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ),
    })
  }
  return s
}

/** El informe en texto plano, para copiarlo a la ficha clínica. */
function informeEnTextoPlano(inf: InformeIa): string {
  return seccionesInforme(inf)
    .map((s, i) => [`${i + 1}. ${s.titulo}`, ...s.texto].join('\n'))
    .join('\n\n')
}

/**
 * Informe ordenado de un audio subido. Lo arma el servidor solo al terminar la transcripción;
 * aquí se espera si aún no está y se muestra como texto ordenado por secciones.
 */
export default function InformeAudio({ id, estado: estadoInicial, informe: informeInicial }: Props) {
  const [estado, setEstado] = useState(estadoInicial ?? null)
  const [informe, setInforme] = useState(informeInicial ?? null)
  const [copiado, setCopiado] = useState(false)

  useEffect(() => {
    if (estado !== 'pendiente') return
    const control = new AbortController()
    esperarInforme(id, control.signal)
      .then((t) => {
        if (control.signal.aborted) return
        setEstado(t.informe_estado ?? null)
        setInforme(t.informe ?? null)
      })
      .catch(() => {
        if (!control.signal.aborted) setEstado('fallido')
      })
    return () => control.abort()
  }, [id, estado])

  useEffect(() => {
    if (!copiado) return
    const t = window.setTimeout(() => setCopiado(false), 2000)
    return () => window.clearTimeout(t)
  }, [copiado])

  if (!estado) return null
  if (estado === 'pendiente') {
    return (
      <p className="transcribir-nota" aria-live="polite">
        Ordenando el informe con IA… suele tardar unos segundos.
      </p>
    )
  }
  if (estado !== 'listo' || !informe) {
    return <p className="transcribir-nota">{AVISOS[estado] ?? AVISOS.fallido}</p>
  }

  const secciones = seccionesInforme(informe)
  return (
    <article className="informe-audio" aria-label="Informe ordenado">
      {secciones.map((s, i) => (
        <section key={s.titulo}>
          <h3>
            {i + 1}. {s.titulo}
          </h3>
          {s.contenido}
        </section>
      ))}
      <p className="transcribir-nota">
        Ordenado con IA a partir de la transcripción. Revisa las palabras dudosas antes de usarlo.
      </p>
      <button
        type="button"
        className="boton-volver"
        onClick={() => navigator.clipboard.writeText(informeEnTextoPlano(informe)).then(() => setCopiado(true))}
      >
        {copiado ? 'Copiado' : 'Copiar informe'}
      </button>
    </article>
  )
}
