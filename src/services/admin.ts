import { api } from './api'

// Panel de administración. La API solo responde a la cuenta de administración.

export type Conteo = { clave: string; cantidad: number }

export type ResumenAdmin = {
  generado: string
  minutosConectado: number
  usuarios: {
    registrados: number
    nuevos_mes: number
    nuevos_hoy: number
    conectados: number
    activos_hoy: number
    activos_7_dias: number
  }
  planes: Conteo[]
  profesiones: Conteo[]
  regiones: Conteo[]
  registrosPorDia: { dia: string; cantidad: number }[]
  minutosPorDia: { dia: string; dictado_seg: number; archivos_seg: number }[]
  minutosMes: { dictado_seg: number; archivos_seg: number; groq_seg?: number }
  archivos: { total: number; mes: number; completadas: number; fallidas: number; en_proceso: number }
  finanzas: {
    lineas: { concepto: string; cantidad: number; precio: number; total: number }[]
    bruto: number
    iva: number
    comision: number
    ingresoNeto: number
    costoTranscripcion: number
    costoFijo: number
    costos: number
    resultado: number
    supuestos: { dolar: number; costoFijoUsd: number; tarifaTranscribeUsdMin: number; iva: number; comision: number }
  }
  profesionales: {
    id: string
    nombre: string
    apellidos: string
    correo: string
    profesion: string
    especialidad: string
    region: string
    plan: string
    creado_en: string
    ultima_actividad: string | null
    dictado_seg: number
    archivos_seg: number
  }[]
}

export const obtenerResumenAdmin = () => api<ResumenAdmin>('/admin/resumen')

/** Avisa a la API que la persona sigue con la aplicación abierta (usuarios conectados). */
export async function latido(): Promise<void> {
  try {
    await api<void>('/actividad', { method: 'POST' })
  } catch {
    // No es importante si un latido falla.
  }
}
