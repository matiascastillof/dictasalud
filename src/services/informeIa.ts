import { api, ErrorApi } from './api'

// «Ordenar con IA»: la API manda el dictado al modelo configurado (Groq o Bedrock) y devuelve
// el informe corregido y por secciones. El texto no se guarda en el servidor.

export type IndicacionIa = {
  tipo: 'iniciar' | 'mantener' | 'ajustar' | 'suspender' | 'examen' | 'control' | 'otra'
  detalle: string
  farmaco: string
  dosis: string
  via: string
  frecuencia: string
}

export type PalabraDudosa = { transcrito: string; propuesto: string; motivo: string; riesgo: 'alto' | 'bajo' }

export type InformeIa = {
  diagnosticos: string[]
  indicaciones: IndicacionIa[]
  alertas: { nivel: 'alta' | 'media'; texto: string }[]
  motivo_consulta: string
  signos_vitales: { nombre: string; valor: string }[]
  examen_fisico: string[]
  examenes: { nombre: string; resultado: string; fuera_de_rango: boolean }[]
  antecedentes: string[]
  palabras_dudosas: PalabraDudosa[]
}

export const MIN_CARACTERES_IA = 20
export const MAX_CARACTERES_IA = 30_000

export async function ordenarConIa(texto: string, motivo: string): Promise<InformeIa> {
  try {
    const r = await api<{ informe: InformeIa }>('/informes/estructurar', {
      method: 'POST',
      json: { texto: texto.trim(), ...(motivo.trim() ? { motivo: motivo.trim().slice(0, 200) } : {}) },
    })
    return r.informe
  } catch (err) {
    if (err instanceof ErrorApi && err.status !== 500) throw err
    throw new ErrorApi(500, 'No pudimos ordenar el informe con IA. Puedes descargarlo igual.')
  }
}
