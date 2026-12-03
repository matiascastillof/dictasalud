import { MAX_INFORMES, type InformeGuardado } from '../services/pacientes'

const fecha = (iso: string) =>
  new Date(iso).toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' })

type Props = {
  informes: InformeGuardado[]
  /** Folio de la consulta en curso: no se lista como "anterior" si ya se guardó. */
  folioActual?: string
}

/** Lista desplegable con los informes anteriores del paciente (más reciente primero). */
export default function InformesAnteriores({ informes: todos, folioActual }: Props) {
  const informes = todos.filter((inf) => inf.folio !== folioActual)
  const actualGuardado = todos.length !== informes.length
  if (informes.length === 0) {
    return <p className="anteriores-vacio">Este paciente aún no tiene informes guardados.</p>
  }

  return (
    <div className="anteriores">
      <ul className="anteriores-lista">
        {informes.map((inf, i) => (
          <li key={inf.id}>
            <details open={i === 0 && informes.length === 1}>
              <summary>
                <span className="anteriores-fecha">{fecha(inf.creado_en)}</span>
                <span className="anteriores-motivo">{inf.motivo || 'Sin motivo'}</span>
                {inf.diagnostico && <span className="anteriores-dx">{inf.diagnostico}</span>}
              </summary>
              <dl className="anteriores-detalle">
                {inf.lugar && (
                  <div>
                    <dt>Lugar</dt>
                    <dd>{inf.lugar}</dd>
                  </div>
                )}
                {inf.desarrollo.trim() && (
                  <div>
                    <dt>Desarrollo</dt>
                    <dd className="anteriores-texto">{inf.desarrollo}</dd>
                  </div>
                )}
                {inf.escalas.length > 0 && (
                  <div>
                    <dt>Escalas</dt>
                    <dd>
                      <ul>
                        {inf.escalas.map((e) => (
                          <li key={e.id ?? e.titulo}>
                            {e.titulo}: <strong>{e.total}</strong> — {e.interpretacion}
                          </li>
                        ))}
                      </ul>
                    </dd>
                  </div>
                )}
                {inf.diagnostico && (
                  <div>
                    <dt>Diagnóstico</dt>
                    <dd className="anteriores-texto">{inf.diagnostico}</dd>
                  </div>
                )}
                {inf.indicaciones && (
                  <div>
                    <dt>Indicaciones</dt>
                    <dd className="anteriores-texto">{inf.indicaciones}</dd>
                  </div>
                )}
                <div>
                  <dt>Folio</dt>
                  <dd>{inf.folio}</dd>
                </div>
              </dl>
            </details>
          </li>
        ))}
      </ul>
      {!actualGuardado && informes.length >= MAX_INFORMES && (
        <p className="anteriores-nota">
          Se guardan los {MAX_INFORMES} informes más recientes: al finalizar esta consulta se reemplazará el del{' '}
          {fecha(informes[informes.length - 1].creado_en)}.
        </p>
      )}
    </div>
  )
}
