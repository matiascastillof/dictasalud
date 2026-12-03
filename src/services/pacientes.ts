import { supabase } from '../lib/supabase'
import type { DatosInforme, Paciente } from '../utils/documento'
import type { TablaInforme } from '../utils/informe'
import { limpiarRut } from '../utils/rut'

/**
 * Pacientes e informes guardados en Supabase (ver supabase/pacientes_informes.sql).
 * Cada profesional solo ve los suyos (RLS) y la base deja máximo 2 informes por paciente.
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

function mensajeError(error: { code?: string; message: string }): string {
  // 42P01 = la tabla no existe: falta ejecutar el SQL.
  if (error.code === '42P01' || /relation .* does not exist|could not find the table/i.test(error.message)) {
    return 'Falta crear las tablas de pacientes en Supabase (supabase/pacientes_informes.sql).'
  }
  return 'No pudimos consultar los informes del paciente. Revisa tu conexión.'
}

/** Busca al paciente por RUT entre los del profesional, con sus informes (más reciente primero). */
export async function buscarPaciente(rut: string): Promise<PacienteGuardado | null> {
  if (!supabase) return null
  const { data, error } = await supabase
    .from('pacientes')
    .select(
      'id, rut, nombre, nacimiento, sexo, alergias, ' +
        'informes (id, folio, motivo, desarrollo, escalas, diagnostico, indicaciones, lugar, creado_en)',
    )
    .eq('rut', limpiarRut(rut))
    .order('creado_en', { referencedTable: 'informes', ascending: false })
    .maybeSingle<PacienteGuardado>()
  if (error) {
    console.error('Supabase (buscar paciente):', error)
    throw new ErrorPacientes(mensajeError(error))
  }
  return data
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
  if (!supabase) throw new ErrorPacientes('Falta configurar la conexión a la base de datos.')
  if (!d.paciente.rut) return

  const { data: paciente, error: errorPaciente } = await supabase
    .from('pacientes')
    .upsert(filaPaciente(d.paciente), { onConflict: 'profesional_id,rut' })
    .select('id')
    .single<{ id: string }>()
  if (errorPaciente) {
    console.error('Supabase (guardar paciente):', errorPaciente)
    throw new ErrorPacientes(mensajeError(errorPaciente))
  }

  const lugar = !d.lugar ? '' : d.lugar.tipo === 'centro' ? d.lugar.centro.nombre : d.lugar.nombre
  const { error } = await supabase.from('informes').upsert(
    {
      paciente_id: paciente.id,
      folio: d.folio,
      motivo: d.motivo,
      desarrollo: d.desarrollo,
      escalas: d.escalas,
      diagnostico: d.diagnostico,
      indicaciones: d.indicaciones,
      lugar,
    },
    { onConflict: 'profesional_id,folio' },
  )
  if (error) {
    console.error('Supabase (guardar informe):', error)
    throw new ErrorPacientes(
      error.code === '42P01' ? mensajeError(error) : 'El informe se descargó, pero no pudimos guardarlo en el historial.',
    )
  }
}
