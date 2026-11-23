import { useEffect, useRef, useState } from 'react'
import { formatearTotal } from '../data/escalas'
import { calcularEscala, type TablaEscala as Tabla } from '../utils/informe'

type Props = {
  tabla: Tabla
  /** Recién agregada: se desplaza hasta ella. */
  nueva?: boolean
  alCambiar: (tabla: Tabla) => void
  alQuitar: () => void
}

/** Tabla de escala clínica dentro del informe: se responde directamente en la tabla. */
export default function TablaEscala({ tabla, nueva, alCambiar, alQuitar }: Props) {
  const [nombre, setNombre] = useState('')
  const [valor, setValor] = useState('')
  const [agregando, setAgregando] = useState(false)
  const contenedor = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!nueva) return
    contenedor.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    contenedor.current?.querySelector('select')?.focus({ preventScroll: true })
  }, [nueva])

  const calculo = calcularEscala(tabla)
  if (!calculo) return null
  const { escala, total, completos, resultado } = calculo

  function agregarExtra() {
    if (!nombre.trim() || !valor.trim()) return
    alCambiar({
      ...tabla,
      extras: [...tabla.extras, { id: crypto.randomUUID(), nombre: nombre.trim(), valor: valor.trim() }],
    })
    setNombre('')
    setValor('')
    setAgregando(false)
  }

  return (
    <div ref={contenedor} className={`informe-tabla ${resultado ? `nivel-${resultado.nivel}` : 'incompleta'}`}>
      <div className="informe-tabla-titulo">
        <div>
          <strong>{escala.nombre}</strong>
          <span>{escala.descripcion}</span>
        </div>
        <button type="button" className="escala-quitar" aria-label={`Quitar tabla ${escala.nombre}`} onClick={alQuitar}>
          ×
        </button>
      </div>

      <table>
        <thead>
          <tr>
            <th>Parámetro</th>
            <th>Respuesta</th>
            <th>Puntos</th>
          </tr>
        </thead>
        <tbody>
          {escala.items.map((item) => {
            const elegida = tabla.respuestas[item.id]
            const opcion = item.opciones[elegida]
            const idCampo = `${tabla.id}-${item.id}`
            return (
              <tr key={item.id} className={opcion ? undefined : 'pendiente'}>
                <td>
                  <label htmlFor={idCampo}>{item.nombre}</label>
                </td>
                <td>
                  <select
                    id={idCampo}
                    value={elegida ?? ''}
                    onChange={(e) =>
                      alCambiar({ ...tabla, respuestas: { ...tabla.respuestas, [item.id]: Number(e.target.value) } })
                    }
                  >
                    <option value="" disabled>
                      Selecciona…
                    </option>
                    {item.opciones.map((o, i) => (
                      <option key={i} value={i}>
                        {o.texto} ({escala.conSigno && o.puntos > 0 ? `+${o.puntos}` : o.puntos})
                      </option>
                    ))}
                  </select>
                </td>
                <td>{opcion ? (escala.conSigno && opcion.puntos > 0 ? `+${opcion.puntos}` : opcion.puntos) : '—'}</td>
              </tr>
            )
          })}
          {tabla.extras.map((x) => (
            <tr key={x.id} className="extra">
              <td>{x.nombre}</td>
              <td>{x.valor}</td>
              <td>
                <button
                  type="button"
                  className="escala-quitar"
                  aria-label={`Quitar ${x.nombre}`}
                  onClick={() => alCambiar({ ...tabla, extras: tabla.extras.filter((y) => y.id !== x.id) })}
                >
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th colSpan={2} aria-live="polite">
              {resultado ? resultado.texto : `Completa los parámetros (${completos} de ${escala.items.length})`}
            </th>
            <th>{resultado ? formatearTotal(escala, total) : '—'}</th>
          </tr>
        </tfoot>
      </table>

      {agregando ? (
        <div className="informe-tabla-extra">
          <input
            aria-label="Parámetro"
            placeholder="Parámetro (ej: Pupilas)"
            value={nombre}
            autoFocus
            onChange={(e) => setNombre(e.target.value)}
          />
          <input
            aria-label="Valor"
            placeholder="Valor (ej: Isocóricas reactivas)"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                agregarExtra()
              } else if (e.key === 'Escape') setAgregando(false)
            }}
          />
          <button type="button" className="editar" onClick={agregarExtra} disabled={!nombre.trim() || !valor.trim()}>
            Agregar
          </button>
          <button type="button" className="editar cancelar" onClick={() => setAgregando(false)}>
            Cancelar
          </button>
        </div>
      ) : (
        <button type="button" className="informe-tabla-mas" onClick={() => setAgregando(true)}>
          + Agregar parámetro (no suma al puntaje)
        </button>
      )}
    </div>
  )
}
