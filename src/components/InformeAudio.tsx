import { useEffect, useState } from 'react'
import FinalizarInforme from './FinalizarInforme'
import { useAreaPrivada } from '../hooks/useAreaPrivada'
import { useRecursosInforme } from '../hooks/useRecursosInforme'
import { seccionesVacias } from '../data/plantillaInforme'
import { nuevoFolio } from '../utils/documento'
import type { InformeIa } from '../services/informeIa'
import { esperarInforme, type EstadoInformeAudio } from '../services/transcripciones'

type Props = {
  id: string
  texto: string
  estado: EstadoInformeAudio | null | undefined
  informe: InformeIa | null | undefined
}

const AVISOS: Partial<Record<EstadoInformeAudio, string>> = {
  fallido: 'No pudimos ordenar este audio con IA. El texto está disponible igual.',
  omitido: 'Este audio no se ordenó con IA (texto muy corto o se alcanzó el máximo diario). El texto está disponible igual.',
}

/**
 * Informe ordenado de un audio subido. Lo arma el servidor solo al terminar la transcripción;
 * aquí se espera si aún no está y se abre en la misma ventana de revisión y descarga de la consulta.
 */
export default function InformeAudio({ id, texto, estado: estadoInicial, informe: informeInicial }: Props) {
  const { perfil, lugar } = useAreaPrivada()
  const recursos = useRecursosInforme(perfil, lugar)
  const [estado, setEstado] = useState(estadoInicial ?? null)
  const [informe, setInforme] = useState(informeInicial ?? null)
  const [abierto, setAbierto] = useState(false)
  const [folio, setFolio] = useState(() => nuevoFolio())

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

  return (
    <>
      <button
        type="button"
        className="boton-registro"
        onClick={() => {
          setFolio(nuevoFolio())
          setAbierto(true)
        }}
      >
        Ver informe ordenado
      </button>
      {abierto && (
        <FinalizarInforme
          key={folio}
          abierto={abierto}
          alCerrar={() => setAbierto(false)}
          perfil={perfil}
          lugar={lugar}
          recursos={recursos}
          motivo=""
          secciones={seccionesVacias()}
          transcripcion={texto}
          tablas={[]}
          folio={folio}
          informeInicial={informe}
        />
      )}
    </>
  )
}
