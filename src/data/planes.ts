// Planes de Dictasalud. Se muestran en la página de inicio y al final del registro.
// Los id se guardan en la ficha del profesional: si cambian, actualizar también la API.

export const PLAN_IDS = ['horas-5', 'horas-15', 'mensual'] as const
export type PlanId = (typeof PLAN_IDS)[number]

export const esPlanId = (v: unknown): v is PlanId => PLAN_IDS.includes(v as PlanId)

export type Plan = {
  id: PlanId
  nombre: string
  precio: string
  /** Texto bajo el precio: "pago único", "al mes", etc. */
  periodo: string
  descripcion: string
  beneficios: string[]
  destacado?: string
}

// Una consulta se calcula en 30 minutos.
const INCLUIDO = [
  'Nota clínica lista para copiar o descargar en PDF o Word',
  'Informe con el logo de tu lugar de trabajo',
  'Escalas clínicas integradas',
]

export const PLANES: Plan[] = [
  {
    id: 'horas-5',
    nombre: '5 horas',
    precio: '$4.990',
    periodo: 'pago único · CLP',
    descripcion: 'Para conocer Dictasalud o para atenciones esporádicas. Te alcanza para unas 10 consultas.',
    beneficios: ['300 minutos de transcripción (≈ 10 consultas)', ...INCLUIDO],
  },
  {
    id: 'horas-15',
    nombre: '15 horas',
    precio: '$13.990',
    periodo: 'pago único · CLP',
    descripcion: 'Para quienes atienden varias veces por semana: unas 30 consultas, con la hora a menor precio.',
    beneficios: ['900 minutos de transcripción (≈ 30 consultas)', 'Ahorras $980 frente a tres planes de 5 horas', ...INCLUIDO],
    destacado: 'Mejor precio por hora',
  },
  {
    id: 'mensual',
    nombre: '30 horas al mes',
    precio: '$23.990',
    periodo: 'al mes · CLP',
    descripcion: 'Para tu práctica diaria: 30 horas que se renuevan cada mes, con la hora al menor precio.',
    beneficios: ['1.800 minutos de transcripción cada mes (≈ 60 consultas)', 'Ahorras $3.990 frente a dos planes de 15 horas', ...INCLUIDO],
  },
]
