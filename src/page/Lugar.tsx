import { useEffect, useRef, useState } from 'react'
import '../css/Consulta.css'
import { useAreaPrivada } from '../hooks/useAreaPrivada'
import LugarTrabajo, { type Lugar as LugarElegido } from '../components/LugarTrabajo'
import LogoLugar from '../components/LogoLugar'
import { detalleLugar, nombreLugar } from '../utils/lugar'
import { MAX_LUGARES } from '../services/lugares'

const claveLugar = (l: LugarElegido) => (l.tipo === 'centro' ? l.centro.id : `${l.region}:${l.nombre}`)

export default function Lugar() {
  const { perfil, lugares, lugar, errorLugares, agregarLugar, elegirLugar, quitarLugar } = useAreaPrivada()
  const [agregando, setAgregando] = useState(false)
  // Evita enviar dos cambios a la vez.
  const [ocupado, setOcupado] = useState(false)
  const alerta = useRef<HTMLDivElement>(null)

  // El error se muestra arriba: se lleva a la vista, porque se suele elegir más abajo en la lista.
  useEffect(() => {
    if (errorLugares) alerta.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [errorLugares])

  async function ejecutar(accion: () => Promise<boolean>) {
    setOcupado(true)
    const ok = await accion()
    setOcupado(false)
    return ok
  }

  const sinLugares = lugares !== null && lugares.length === 0
  const mostrarBuscador = agregando || sinLugares
  const lleno = (lugares?.length ?? 0) >= MAX_LUGARES

  return (
    <div className="privada-pagina lugar-pagina">
      <header className="privada-cabecera">
        <h1>Lugares de trabajo</h1>
        <p>
          Guarda los lugares donde atiendes y elige en cuál estás hoy. Quedan guardados aunque cierres sesión.
        </p>
      </header>

      {errorLugares && (
        <div ref={alerta} className="registro-alerta" role="alert">
          <p>{errorLugares}</p>
        </div>
      )}

      {lugares === null ? (
        <p className="privada-cargando">Cargando tus lugares de trabajo…</p>
      ) : (
        !sinLugares && (
          <section className="registro-tarjeta" aria-labelledby="lugares-titulo">
            <h2 id="lugares-titulo" className="perfil-subtitulo">
              ¿Dónde estás atendiendo?
            </h2>
            <ul className="lugares-guardados">
              {lugares.map((l) => (
                <li key={l.id} className={l.actual ? 'actual' : undefined}>
                  <button
                    type="button"
                    className="lugar-opcion"
                    aria-pressed={l.actual}
                    disabled={ocupado}
                    onClick={() => !l.actual && void ejecutar(() => elegirLugar(l.id))}
                  >
                    <span className="lugar-radio" aria-hidden="true" />
                    <span className="lugar-opcion-texto">
                      <strong>{nombreLugar(l.lugar)}</strong>
                      <span>{detalleLugar(l.lugar)}</span>
                    </span>
                    {l.actual && <span className="lugar-actual">Atendiendo aquí</span>}
                  </button>
                  <button
                    type="button"
                    className="lugar-quitar"
                    disabled={ocupado}
                    aria-label={`Quitar ${nombreLugar(l.lugar)}`}
                    onClick={() => {
                      if (window.confirm(`¿Quitar "${nombreLugar(l.lugar)}" de tus lugares de trabajo?`)) {
                        void ejecutar(() => quitarLugar(l.id))
                      }
                    }}
                  >
                    Quitar
                  </button>
                </li>
              ))}
            </ul>
            {!mostrarBuscador &&
              (lleno ? (
                <p className="lugar-total">
                  Tienes {MAX_LUGARES} lugares guardados, el máximo. Quita uno para agregar otro.
                </p>
              ) : (
                <button type="button" className="boton-volver lugar-agregar" onClick={() => setAgregando(true)}>
                  + Agregar lugar de trabajo
                </button>
              ))}
          </section>
        )
      )}

      {lugares !== null && mostrarBuscador && !lleno && (
        <section className="registro-tarjeta" aria-labelledby="agregar-titulo">
          <div className="lugar-agregar-cabecera">
            <h2 id="agregar-titulo" className="perfil-subtitulo">
              {sinLugares ? 'Agrega tu lugar de trabajo' : 'Agregar lugar de trabajo'}
            </h2>
            {!sinLugares && (
              <button type="button" className="editar" onClick={() => setAgregando(false)}>
                Cancelar
              </button>
            )}
          </div>
          <LugarTrabajo
            regionInicial={perfil.region}
            comunaInicial={perfil.comuna}
            alElegir={(nuevo) =>
              void ejecutar(async () => {
                const ok = await agregarLugar(nuevo)
                if (ok) setAgregando(false)
                return ok
              })
            }
          />
        </section>
      )}

      {lugar && <LogoLugar key={claveLugar(lugar)} idUsuario={perfil.id} lugar={lugar} />}
    </div>
  )
}
