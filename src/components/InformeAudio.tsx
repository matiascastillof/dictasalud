import { useEffect, useState } from 'react'
import InformeTexto from './InformeTexto'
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

/**
 * Informe ordenado de un audio subido. Lo arma el servidor solo al terminar la transcripción;
 * aquí se espera si aún no está y se muestra como texto ordenado por secciones.
 */
export default function InformeAudio({ id, estado: estadoInicial, informe: informeInicial }: Props) {
  const [estado, setEstado] = useState(estadoInicial ?? null)
  const [informe, setInforme] = useState(informeInicial ?? null)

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

  return <InformeTexto informe={informe} />
}
