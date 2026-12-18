import type { InformeIa } from '../services/informeIa'

/**
 * Secciones editables del informe ordenado con IA, en el orden en que van en el PDF y el Word:
 * diagnóstico, indicaciones y hallazgos arriba; luego motivo, examen físico, exámenes y antecedentes.
 * Cada sección es texto con el formato de las plantillas: "- " es viñeta y "Etiqueta: texto" va en negrita.
 */
export type SeccionesIa = {
  diagnostico: string
  indicaciones: string
  hallazgos: string
  motivo: string
  examenFisico: string
  examenes: string
  antecedentes: string
}

export const TITULOS_IA: Record<keyof SeccionesIa, string> = {
  diagnostico: 'Diagnóstico',
  indicaciones: 'Indicaciones',
  hallazgos: 'Hallazgos relevantes',
  motivo: 'Motivo de consulta',
  examenFisico: 'Examen físico y signos vitales',
  examenes: 'Exámenes',
  antecedentes: 'Antecedentes',
}

const vinetas = (xs: string[]) => xs.map((x) => x.trim()).filter(Boolean).map((x) => `- ${x}`).join('\n')
const unaOVarias = (xs: string[]) => {
  const limpias = xs.map((x) => x.trim()).filter(Boolean)
  return limpias.length === 1 ? limpias[0] : vinetas(limpias)
}

/** Pasa el JSON del modelo a texto editable por sección. */
export function seccionesDesdeIa(inf: InformeIa, motivoElegido: string): SeccionesIa {
  const indicaciones = inf.indicaciones.map((i) => {
    const detalle = i.detalle || [i.farmaco, i.dosis, i.via, i.frecuencia].filter(Boolean).join(' ')
    return i.tipo === 'suspender' && !/suspend/i.test(detalle) ? `SUSPENDER: ${detalle}` : detalle
  })
  const signos = inf.signos_vitales.filter((s) => s.nombre && s.valor).map((s) => `${s.nombre}: ${s.valor}`)
  const examenes = inf.examenes
    .filter((e) => e.nombre || e.resultado)
    .map((e) => `${e.nombre ? `${e.nombre}: ` : ''}${e.resultado}${e.fuera_de_rango ? ' (fuera de rango)' : ''}`)
  return {
    diagnostico: unaOVarias(inf.diagnosticos),
    indicaciones: vinetas(indicaciones),
    hallazgos: vinetas(inf.alertas.map((a) => a.texto)),
    motivo: inf.motivo_consulta.trim() || motivoElegido,
    examenFisico: [...signos, vinetas(inf.examen_fisico)].filter(Boolean).join('\n'),
    examenes: examenes.join('\n'),
    antecedentes: vinetas(inf.antecedentes),
  }
}

/**
 * Cambia el texto propuesto por la IA por la corrección del profesional, solo si aparece una única
 * vez en todo el informe: "2,5 mg" puede estar en dos fármacos y no hay que adivinar cuál.
 * Devuelve cuántas veces aparecía; si no era una, las secciones quedan igual.
 */
export function aplicarCorreccion(
  secciones: SeccionesIa,
  propuesto: string,
  correccion: string,
): { secciones: SeccionesIa; veces: number } {
  const p = propuesto.trim()
  if (!p) return { secciones, veces: 0 }
  const re = new RegExp(p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
  const veces = Object.values(secciones).reduce((n, v) => n + (v.match(re)?.length ?? 0), 0)
  if (veces !== 1) return { secciones, veces }
  return {
    secciones: Object.fromEntries(Object.entries(secciones).map(([k, v]) => [k, v.replace(re, () => correccion.trim())])) as SeccionesIa,
    veces,
  }
}
