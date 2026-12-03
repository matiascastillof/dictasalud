import { useCallback, useEffect, useRef, useState } from 'react'
import { buscarPaciente, ErrorPacientes, type PacienteGuardado } from '../services/pacientes'
import { limpiarRut, validarRut } from '../utils/rut'

export type BusquedaPaciente =
  | { estado: 'sin-rut' }
  | { estado: 'buscando' }
  | { estado: 'nuevo' }
  | { estado: 'encontrado'; paciente: PacienteGuardado }
  | { estado: 'error'; mensaje: string }

/**
 * Busca al paciente (y sus informes anteriores) cada vez que cambia el RUT y es válido.
 * `alEncontrar` se llama cuando la búsqueda encuentra al paciente.
 */
export function usePacienteGuardado(rut: string, alEncontrar?: (paciente: PacienteGuardado) => void) {
  const limpio = validarRut(rut) ? limpiarRut(rut) : ''
  // Último resultado y el RUT al que corresponde.
  const [resultado, setResultado] = useState<{ rut: string; busqueda: BusquedaPaciente } | null>(null)
  const [intento, setIntento] = useState(0)
  const avisar = useRef(alEncontrar)

  useEffect(() => {
    avisar.current = alEncontrar
  })

  useEffect(() => {
    if (!limpio) return
    let activo = true
    // Espera a que se termine de escribir el RUT antes de consultar.
    const id = window.setTimeout(() => {
      buscarPaciente(limpio)
        .then((paciente) => {
          if (!activo) return
          setResultado({ rut: limpio, busqueda: paciente ? { estado: 'encontrado', paciente } : { estado: 'nuevo' } })
          if (paciente) avisar.current?.(paciente)
        })
        .catch((err) => {
          if (!activo) return
          setResultado({
            rut: limpio,
            busqueda: {
              estado: 'error',
              mensaje: err instanceof ErrorPacientes ? err.message : 'No pudimos consultar al paciente.',
            },
          })
        })
    }, 300)
    return () => {
      activo = false
      window.clearTimeout(id)
    }
  }, [limpio, intento])

  const busqueda: BusquedaPaciente = !limpio
    ? { estado: 'sin-rut' }
    : resultado?.rut === limpio
      ? resultado.busqueda
      : { estado: 'buscando' }

  const recargar = useCallback(() => setIntento((n) => n + 1), [])
  return { busqueda, recargar }
}
