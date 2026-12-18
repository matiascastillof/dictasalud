import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import '../css/Register.css'
import '../css/Admin.css'
import { useSesion } from '../hooks/useSesion'
import { ADMIN_CORREO } from '../config'
import { ErrorApi } from '../services/api'
import { obtenerResumenAdmin, type Conteo, type ResumenAdmin } from '../services/admin'
import { PROFESIONES } from '../data/especialidades'
import { PLANES } from '../data/planes'

/** Cada cuántos segundos se actualiza el panel. */
const REFRESCO_SEG = 30

const pesos = new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP', maximumFractionDigits: 0 })
const numero = new Intl.NumberFormat('es-CL')
const minutos = (seg: number) => numero.format(Math.round(seg / 60))

const NOMBRE_PLAN: Record<string, string> = {
  ...Object.fromEntries(PLANES.map((p) => [p.id, p.nombre])),
  sin_plan: 'Sin plan',
}
const NOMBRE_PROFESION: Record<string, string> = Object.fromEntries(PROFESIONES.map((p) => [p.id, p.nombre]))

function fechaCorta(iso: string) {
  const [, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}`
}

function haceCuanto(iso: string | null) {
  if (!iso) return 'Nunca'
  const seg = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000)
  if (seg < 60) return 'Ahora'
  if (seg < 3600) return `Hace ${Math.floor(seg / 60)} min`
  if (seg < 86400) return `Hace ${Math.floor(seg / 3600)} h`
  return `Hace ${Math.floor(seg / 86400)} d`
}

function Indicador({ titulo, valor, detalle, destacado }: { titulo: string; valor: string; detalle?: string; destacado?: boolean }) {
  return (
    <div className={`registro-tarjeta admin-indicador ${destacado ? 'destacado' : ''}`}>
      <span>{titulo}</span>
      <strong>{valor}</strong>
      {detalle && <small>{detalle}</small>}
    </div>
  )
}

/** Gráfico de barras por día (una o dos series apiladas). */
function BarrasDia({
  datos,
  series,
  formato,
}: {
  datos: { dia: string; valores: number[] }[]
  series: { nombre: string; clase: string }[]
  formato: (v: number) => string
}) {
  const ancho = 720
  const alto = 200
  const margen = { arriba: 12, abajo: 24, izquierda: 8, derecha: 8 }
  const max = Math.max(1, ...datos.map((d) => d.valores.reduce((a, b) => a + b, 0)))
  const paso = (ancho - margen.izquierda - margen.derecha) / datos.length
  const barra = Math.max(2, paso * 0.7)
  const util = alto - margen.arriba - margen.abajo

  return (
    <figure className="admin-grafico">
      <svg viewBox={`0 0 ${ancho} ${alto}`} role="img" aria-label="Gráfico de barras por día">
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} className="admin-guia" x1={0} x2={ancho} y1={margen.arriba + util * (1 - f)} y2={margen.arriba + util * (1 - f)} />
        ))}
        {datos.map((d, i) => {
          let base = alto - margen.abajo
          const x = margen.izquierda + i * paso + (paso - barra) / 2
          const total = d.valores.reduce((a, b) => a + b, 0)
          return (
            <g key={d.dia}>
              <title>{`${fechaCorta(d.dia)}: ${series.map((s, k) => `${s.nombre} ${formato(d.valores[k])}`).join(' · ')}`}</title>
              {d.valores.map((v, k) => {
                const h = (v / max) * util
                base -= h
                return h > 0 ? <rect key={k} className={series[k].clase} x={x} y={base} width={barra} height={h} rx={2} /> : null
              })}
              {total === 0 && <rect className="admin-vacio" x={x} y={alto - margen.abajo - 1} width={barra} height={1} />}
              {i % 5 === 0 && (
                <text className="admin-eje" x={x + barra / 2} y={alto - 6} textAnchor="middle">
                  {fechaCorta(d.dia)}
                </text>
              )}
            </g>
          )
        })}
      </svg>
      <figcaption className="admin-leyenda">
        {series.map((s) => (
          <span key={s.nombre}>
            <i className={s.clase} /> {s.nombre}
          </span>
        ))}
        <span className="admin-maximo">Máximo diario: {formato(max)}</span>
      </figcaption>
    </figure>
  )
}

/** Barras horizontales para una distribución. */
function Distribucion({ datos, nombres }: { datos: Conteo[]; nombres?: Record<string, string> }) {
  const total = datos.reduce((s, d) => s + d.cantidad, 0)
  const max = Math.max(1, ...datos.map((d) => d.cantidad))
  if (!total) return <p className="admin-sin-datos">Sin datos todavía.</p>
  return (
    <ul className="admin-distribucion">
      {datos.map((d) => (
        <li key={d.clave}>
          <span className="admin-dist-nombre">{nombres?.[d.clave] ?? d.clave}</span>
          <span className="admin-dist-barra">
            <span style={{ width: `${(d.cantidad / max) * 100}%` }} />
          </span>
          <span className="admin-dist-valor">
            {numero.format(d.cantidad)} <small>({Math.round((d.cantidad / total) * 100)}%)</small>
          </span>
        </li>
      ))}
    </ul>
  )
}

export default function Admin() {
  const { usuario, cargando } = useSesion()
  const [resumen, setResumen] = useState<ResumenAdmin | null>(null)
  const [error, setError] = useState<{ mensaje: string; sinPermiso?: boolean } | null>(null)
  const [busqueda, setBusqueda] = useState('')
  const [, setReloj] = useState(0)

  const cargar = useCallback(async () => {
    try {
      setResumen(await obtenerResumenAdmin())
      setError(null)
    } catch (err) {
      const sinPermiso = err instanceof ErrorApi && err.status === 403
      setError({ mensaje: sinPermiso ? 'Esta sección es solo para la administración de Dictasalud.' : 'No pudimos cargar los datos del panel.', sinPermiso })
    }
  }, [])

  useEffect(() => {
    if (!usuario) return
    cargar()
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') cargar()
    }, REFRESCO_SEG * 1000)
    // Actualiza los textos "hace X min" sin pedir datos.
    const reloj = window.setInterval(() => setReloj((n) => n + 1), 10_000)
    return () => {
      window.clearInterval(id)
      window.clearInterval(reloj)
    }
  }, [usuario, cargar])

  const lista = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    const todos = resumen?.profesionales ?? []
    if (!q) return todos
    return todos.filter((p) =>
      [p.nombre, p.apellidos, p.correo, p.especialidad, p.region].some((v) => v?.toLowerCase().includes(q)),
    )
  }, [resumen, busqueda])

  if (cargando) return null
  if (!usuario) return <Navigate to="/login" replace />

  if (error?.sinPermiso || (usuario.email !== ADMIN_CORREO && !resumen)) {
    return (
      <div className="registro admin">
        <main className="admin-contenedor">
          <div className="registro-tarjeta admin-aviso">
            <h1>Sin acceso</h1>
            <p>{error?.mensaje ?? 'Esta sección es solo para la administración de Dictasalud.'}</p>
            <Link className="boton-registro" to="/app">
              Ir a mi espacio
            </Link>
          </div>
        </main>
      </div>
    )
  }

  const u = resumen?.usuarios
  const f = resumen?.finanzas
  const conectadoDesde = Date.now() - (resumen?.minutosConectado ?? 5) * 60_000

  return (
    <div className="registro admin">
      <main className="admin-contenedor">
        <header className="admin-cabecera">
          <div>
            <p className="admin-sobretitulo">Administración</p>
            <h1>Panel de Dictasalud</h1>
          </div>
          <div className="admin-actualizado">
            <span className="admin-pulso" aria-hidden="true" />
            {resumen ? `Actualizado ${haceCuanto(resumen.generado).toLowerCase()}` : 'Cargando…'}
            <button type="button" className="boton-volver" onClick={cargar}>
              Actualizar
            </button>
          </div>
        </header>

        {error && (
          <div className="registro-alerta" role="alert">
            <p>{error.mensaje}</p>
          </div>
        )}

        {resumen && u && f && (
          <>
            <section className="admin-indicadores" aria-label="Indicadores">
              <Indicador titulo="Conectados ahora" valor={numero.format(u.conectados)} detalle={`Activos en los últimos ${resumen.minutosConectado} min`} destacado />
              <Indicador titulo="Usuarios registrados" valor={numero.format(u.registrados)} detalle={`${numero.format(u.nuevos_hoy)} hoy · ${numero.format(u.nuevos_mes)} este mes`} />
              <Indicador titulo="Activos" valor={numero.format(u.activos_hoy)} detalle={`hoy · ${numero.format(u.activos_7_dias)} en 7 días`} />
              <Indicador titulo="Minutos este mes" valor={minutos(resumen.minutosMes.dictado_seg + resumen.minutosMes.archivos_seg)} detalle={`${minutos(resumen.minutosMes.dictado_seg)} dictado · ${minutos(resumen.minutosMes.archivos_seg)} audios`} />
              <Indicador
                titulo="Resultado del mes (estimado)"
                valor={pesos.format(f.resultado)}
                detalle={f.resultado >= 0 ? 'Ganancia' : 'Pérdida'}
                destacado={f.resultado >= 0}
              />
            </section>

            <div className="admin-grilla">
              <section className="registro-tarjeta admin-bloque admin-ancho">
                <h2>Registros por día</h2>
                <p className="admin-bajada">Últimos 30 días</p>
                <BarrasDia
                  datos={resumen.registrosPorDia.map((d) => ({ dia: d.dia, valores: [d.cantidad] }))}
                  series={[{ nombre: 'Nuevos usuarios', clase: 'serie-1' }]}
                  formato={(v) => numero.format(v)}
                />
              </section>

              <section className="registro-tarjeta admin-bloque admin-ancho">
                <h2>Minutos transcritos por día</h2>
                <p className="admin-bajada">Últimos 30 días · los audios subidos son los que procesa Amazon Transcribe</p>
                <BarrasDia
                  datos={resumen.minutosPorDia.map((d) => ({ dia: d.dia, valores: [d.dictado_seg, d.archivos_seg] }))}
                  series={[
                    { nombre: 'Dictado', clase: 'serie-1' },
                    { nombre: 'Audios subidos', clase: 'serie-2' },
                  ]}
                  formato={(v) => `${minutos(v)} min`}
                />
              </section>

              <section className="registro-tarjeta admin-bloque">
                <h2>Ganancias y pérdidas del mes</h2>
                <p className="admin-bajada">Estimado según el plan que eligió cada profesional (aún no hay pagos en línea).</p>
                <table className="admin-tabla admin-finanzas">
                  <tbody>
                    {f.lineas.map((l) => (
                      <tr key={l.concepto}>
                        <td>
                          {l.concepto} <small>× {numero.format(l.cantidad)}</small>
                        </td>
                        <td>{pesos.format(l.total)}</td>
                      </tr>
                    ))}
                    <tr className="admin-subtotal">
                      <td>Ventas (con IVA)</td>
                      <td>{pesos.format(f.bruto)}</td>
                    </tr>
                    <tr>
                      <td>IVA ({Math.round(f.supuestos.iva * 100)}%)</td>
                      <td>−{pesos.format(f.iva)}</td>
                    </tr>
                    <tr>
                      <td>Comisión de pago ({(f.supuestos.comision * 100).toFixed(1)}%)</td>
                      <td>−{pesos.format(f.comision)}</td>
                    </tr>
                    <tr className="admin-subtotal">
                      <td>Ingreso neto</td>
                      <td>{pesos.format(f.ingresoNeto)}</td>
                    </tr>
                    <tr>
                      <td>
                        Transcripción de audios{' '}
                        <small>
                          ({minutos(resumen.minutosMes.archivos_seg - (resumen.minutosMes.groq_seg ?? 0))} min AWS ·{' '}
                          {minutos(resumen.minutosMes.groq_seg ?? 0)} min Groq)
                        </small>
                      </td>
                      <td>−{pesos.format(f.costoTranscripcion)}</td>
                    </tr>
                    <tr>
                      <td>
                        Infraestructura fija <small>(US${numero.format(f.supuestos.costoFijoUsd)})</small>
                      </td>
                      <td>−{pesos.format(f.costoFijo)}</td>
                    </tr>
                    <tr className={`admin-total ${f.resultado >= 0 ? 'positivo' : 'negativo'}`}>
                      <td>{f.resultado >= 0 ? 'Ganancia' : 'Pérdida'}</td>
                      <td>{pesos.format(f.resultado)}</td>
                    </tr>
                  </tbody>
                </table>
                <p className="admin-nota">Dólar a {pesos.format(f.supuestos.dolar)}. Los supuestos se cambian en /etc/dictasalud-api.env.</p>
              </section>

              <section className="registro-tarjeta admin-bloque">
                <h2>Usuarios por plan</h2>
                <Distribucion datos={resumen.planes} nombres={NOMBRE_PLAN} />
                <h2 className="admin-separado">Por profesión</h2>
                <Distribucion datos={resumen.profesiones} nombres={NOMBRE_PROFESION} />
                <h2 className="admin-separado">Por región</h2>
                <Distribucion datos={resumen.regiones} />
              </section>

              <section className="registro-tarjeta admin-bloque">
                <h2>Audios subidos (Amazon Transcribe)</h2>
                <ul className="admin-cifras">
                  <li><span>Total</span><strong>{numero.format(resumen.archivos.total)}</strong></li>
                  <li><span>Este mes</span><strong>{numero.format(resumen.archivos.mes)}</strong></li>
                  <li><span>Completadas</span><strong>{numero.format(resumen.archivos.completadas)}</strong></li>
                  <li><span>En proceso</span><strong>{numero.format(resumen.archivos.en_proceso)}</strong></li>
                  <li><span>Fallidas</span><strong>{numero.format(resumen.archivos.fallidas)}</strong></li>
                </ul>
              </section>

              <section className="registro-tarjeta admin-bloque admin-ancho">
                <div className="admin-tabla-cabecera">
                  <h2>Profesionales</h2>
                  <input
                    type="search"
                    placeholder="Buscar por nombre, correo, especialidad o región"
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                  />
                </div>
                <div className="admin-tabla-scroll">
                  <table className="admin-tabla">
                    <thead>
                      <tr>
                        <th>Profesional</th>
                        <th>Profesión</th>
                        <th>Plan</th>
                        <th>Minutos usados</th>
                        <th>Registro</th>
                        <th>Última actividad</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lista.map((p) => {
                        const conectado = p.ultima_actividad !== null && new Date(p.ultima_actividad).getTime() > conectadoDesde
                        return (
                          <tr key={p.id}>
                            <td>
                              <strong>
                                {p.nombre} {p.apellidos}
                              </strong>
                              <small>{p.correo}</small>
                            </td>
                            <td>
                              {NOMBRE_PROFESION[p.profesion] ?? p.profesion}
                              <small>{p.especialidad}</small>
                            </td>
                            <td>{NOMBRE_PLAN[p.plan] ?? p.plan}</td>
                            <td>{minutos(p.dictado_seg + p.archivos_seg)} min</td>
                            <td>{new Date(p.creado_en).toLocaleDateString('es-CL')}</td>
                            <td>
                              <span className={`admin-estado ${conectado ? 'en-linea' : ''}`}>
                                {conectado ? 'Conectado' : haceCuanto(p.ultima_actividad)}
                              </span>
                            </td>
                          </tr>
                        )
                      })}
                      {lista.length === 0 && (
                        <tr>
                          <td colSpan={6} className="admin-sin-datos">
                            No hay profesionales que coincidan.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
                <p className="admin-nota">Se muestran los 200 registros más recientes.</p>
              </section>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
