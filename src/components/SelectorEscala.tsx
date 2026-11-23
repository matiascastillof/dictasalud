import { useState } from 'react'
import { AREAS, ESCALAS, type Escala } from '../data/escalas'

/** Quita tildes y mayúsculas para buscar "glasgow" o "barthel" sin importar cómo se escriba. */
const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

function rango(escala: Escala, puntos: number[]) {
  const min = Math.min(...puntos)
  const max = Math.max(...puntos)
  const signo = (n: number) => (escala.conSigno && n > 0 ? `+${n}` : String(n))
  return min === max ? signo(min) : `${signo(min)} a ${signo(max)}`
}

/** Rango del puntaje total: suma de los mínimos y de los máximos de cada ítem. */
function rangoTotal(escala: Escala) {
  const suma = (f: (p: number[]) => number) =>
    escala.items.reduce((s, item) => s + f(item.opciones.map((o) => o.puntos)), 0)
  return rango(escala, [suma((p) => Math.min(...p)), suma((p) => Math.max(...p))])
}

/** Catálogo de escalas: buscar, ver una vista previa y agregarla al informe. */
export default function SelectorEscala({ alAgregar }: { alAgregar: (escalaId: string) => void }) {
  const [area, setArea] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [abiertaId, setAbiertaId] = useState<string | null>(null)

  const termino = normalizar(busqueda.trim())
  const disponibles = ESCALAS.filter(
    (e) =>
      (!area || e.area === area) &&
      (!termino || normalizar(`${e.nombre} ${e.descripcion} ${e.area}`).includes(termino)),
  )

  return (
    <div className="escala">
      <div className="escala-filtros">
        <label className="sr-only" htmlFor="escala-buscar">
          Buscar escala
        </label>
        <input
          id="escala-buscar"
          type="search"
          placeholder="Buscar escala (ej: Glasgow)"
          value={busqueda}
          onChange={(e) => setBusqueda(e.target.value)}
        />
        <label className="sr-only" htmlFor="escala-area">
          Área
        </label>
        <select id="escala-area" value={area} onChange={(e) => setArea(e.target.value)}>
          <option value="">Todas las áreas</option>
          {AREAS.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </select>
      </div>

      {disponibles.length === 0 ? (
        <p className="escala-vacia">No hay escalas que coincidan con la búsqueda.</p>
      ) : (
        <ul className="escala-catalogo">
          {disponibles.map((e) => {
            const abierta = abiertaId === e.id
            return (
              <li key={e.id} className={abierta ? 'abierta' : undefined}>
                <button
                  type="button"
                  className="escala-opcion"
                  aria-expanded={abierta}
                  onClick={() => setAbiertaId(abierta ? null : e.id)}
                >
                  <span className="escala-opcion-texto">
                    <strong>{e.nombre}</strong>
                    <span>
                      {e.area} · {e.items.length} {e.items.length === 1 ? 'parámetro' : 'parámetros'}
                    </span>
                  </span>
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>

                {abierta && (
                  <div className="escala-preview">
                    <p>{e.descripcion}</p>
                    <table>
                      <thead>
                        <tr>
                          <th>Parámetro</th>
                          <th>Puntos</th>
                        </tr>
                      </thead>
                      <tbody>
                        {e.items.slice(0, 6).map((item) => (
                          <tr key={item.id}>
                            <td>{item.nombre}</td>
                            <td>{rango(e, item.opciones.map((o) => o.puntos))}</td>
                          </tr>
                        ))}
                        {e.items.length > 6 && (
                          <tr className="escala-preview-mas">
                            <td colSpan={2}>+ {e.items.length - 6} parámetros más</td>
                          </tr>
                        )}
                      </tbody>
                      <tfoot>
                        <tr>
                          <th>Total</th>
                          <th>{rangoTotal(e)}</th>
                        </tr>
                      </tfoot>
                    </table>
                    <button
                      type="button"
                      className="boton-registro escala-agregar"
                      onClick={() => {
                        alAgregar(e.id)
                        setAbiertaId(null)
                      }}
                    >
                      Agregar al informe →
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
