import { api, ErrorApi } from './api'
import type { DatosInforme, Paciente } from '../utils/documento'
import type { TablaInforme } from '../utils/informe'
import { limpiarRut } from '../utils/rut'

/**
 * Pacientes e informes guardados en la base de datos de AWS, a través de la API.
 * Cada profesional solo ve los suyos y la base deja máximo 2 informes por paciente.
 */

/** Cantidad máxima de informes que se guardan por paciente. */
export const MAX_INFORMES = 2

export type InformeGuardado = {
  id: string
  folio: string
  motivo: string
  desarrollo: string
  escalas: TablaInforme[]
  diagnostico: string
  indicaciones: string
  lugar: string
  creado_en: string
}

export type PacienteGuardado = {
  id: string
  rut: string
  nombre: string
  nacimiento: string | null
  sexo: string
  alergias: string
  informes: InformeGuardado[]
}

export class ErrorPacientes extends Error {
  constructor(mensaje: string) {
    super(mensaje)
    this.name = 'ErrorPacientes'
  }
}

function mensajeError(err: unknown, porDefecto: string): string {
  if (err instanceof ErrorApi && (err.status === 0 || err.status === 401)) return err.message
  return porDefecto
}

/** Busca al paciente por RUT entre los del profesional, con sus informes (más reciente primero). */
export async function buscarPaciente(rut: string): Promise<PacienteGuardado | null> {
  try {
    return await api<PacienteGuardado>(`/pacientes/${encodeURIComponent(limpiarRut(rut))}`)
  } catch (err) {
    if (err instanceof ErrorApi && err.status === 404) return null
    console.error('API (buscar paciente):', err)
    throw new ErrorPacientes(mensajeError(err, 'No pudimos consultar los informes del paciente. Revisa tu conexión.'))
  }
}

/** Datos del paciente tal como se guardan en la tabla. */
function filaPaciente(p: Paciente) {
  return {
    rut: limpiarRut(p.rut),
    nombre: p.nombre,
    nacimiento: p.nacimiento || null,
    sexo: p.sexo,
    alergias: p.alergias,
  }
}

/**
 * Guarda (o actualiza, si se vuelve a descargar) el informe de la consulta y los
 * datos del paciente. Si el paciente ya tenía 2 informes, la base borra el más antiguo.
 */
export async function guardarInforme(d: DatosInforme): Promise<void> {
  if (!d.paciente.rut) return

  const lugar = !d.lugar ? '' : d.lugar.tipo === 'centro' ? d.lugar.centro.nombre : d.lugar.nombre
  try {
    await api('/informes', {
      method: 'POST',
      json: {
        paciente: filaPaciente(d.paciente),
        informe: {
          folio: d.folio,
          motivo: d.motivo,
          desarrollo: d.desarrollo,
          escalas: d.escalas,
          diagnostico: d.diagnostico,
          indicaciones: d.indicaciones,
          lugar,
        },
      },
    })
  } catch (err) {
    console.error('API (guardar informe):', err)
    throw new ErrorPacientes(
      mensajeError(err, 'El informe se descargó, pero no pudimos guardarlo en el historial.'),
    )
  }
}
