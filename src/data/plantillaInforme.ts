// Formato del informe descargable. Cada sección se llena a partir de la transcripción
// (más adelante, con el modelo) y el profesional puede editarla.
//
// Dentro de una sección:
// - "Etiqueta: texto" muestra la etiqueta en negrita (ej: "Actitud: hostil.").
// - Una línea que empieza con "- " o "• " se muestra como viñeta.

export type SeccionPlantilla = { id: string; titulo: string; ayuda: string }

export const SECCIONES_INFORME: SeccionPlantilla[] = [
  {
    id: 'ingreso',
    titulo: 'Antecedentes de ingreso',
    ayuda: 'Procedencia, acompañante y motivo de derivación.',
  },
  {
    id: 'clinicos',
    titulo: 'Antecedentes clínicos',
    ayuda: '- Diagnósticos\n- Hospitalizaciones previas\n- Tratamientos o dispositivos anteriores',
  },
  {
    id: 'sociales',
    titulo: 'Antecedentes sociales y hábitos',
    ayuda: 'Escolaridad, con quién vive, religión, consumo de alcohol, tabaco y drogas, autonomía y comunicación.',
  },
  {
    id: 'conductuales',
    titulo: 'Antecedentes conductuales previos al ingreso',
    ayuda: '- Agitación o agresiones\n- Autolesiones\n- Caídas o accidentes',
  },
  {
    id: 'examenFisico',
    titulo: 'Examen físico general',
    ayuda: 'Condiciones generales, vestimenta e higiene, contextura, conducta motora.',
  },
  {
    id: 'examenMental',
    titulo: 'Examen mental',
    ayuda: 'Actitud: …\nLenguaje: …\nÁnimo y afecto: …\nPensamiento: …\nAlteraciones: …\nRiesgo suicida: …',
  },
  {
    id: 'patrones',
    titulo: 'Valoración por patrones funcionales',
    ayuda:
      'Percepción y manejo de salud: …\nNutricional-metabólico: …\nEliminación: …\nActividad-ejercicio: …\nSueño-descanso: …\nCognitivo-perceptual: …\nAutopercepción-autoconcepto: …\nRol-relaciones: …\nSexualidad-reproducción: …\nAdaptación-tolerancia al estrés: …\nValores-creencias: …',
  },
  {
    id: 'evolucion',
    titulo: 'Evolución',
    ayuda: 'Sesiones individuales: …\nSesiones grupales: …\nControles: …\nHitos: …',
  },
  {
    id: 'egreso',
    titulo: 'Egreso',
    ayuda: 'Cumplimiento de objetivos, cierre del proceso y coordinación con la red.',
  },
]

/** Texto de cada sección, por id. */
export type SeccionesInforme = Record<string, string>

export const seccionesVacias = (): SeccionesInforme =>
  Object.fromEntries(SECCIONES_INFORME.map((s) => [s.id, '']))

/** Secciones con texto, numeradas en orden: "1. Antecedentes de ingreso", … */
export function seccionesConTexto(secciones: SeccionesInforme): { titulo: string; texto: string }[] {
  return SECCIONES_INFORME.filter((s) => secciones[s.id]?.trim()).map((s, i) => ({
    titulo: `${i + 1}. ${s.titulo}`,
    texto: secciones[s.id].trim(),
  }))
}
