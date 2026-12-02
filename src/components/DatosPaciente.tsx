import { useEffect, useRef, useState, type FormEvent } from 'react'
import { MOTIVOS_CONSULTA, SIN_ALERGIAS } from '../data/motivos'
import { FICHA_VACIA, type FichaPaciente } from '../utils/documento'
import { formatearRut, validarRut } from '../utils/rut'

type Props = {
  abierto: boolean
  /** Datos ya ingresados (al editar), o null en una consulta nueva. */
  inicial: FichaPaciente | null
  alGuardar: (ficha: FichaPaciente) => void
  alCerrar: () => void
}

type Errores = Partial<Record<'nombre' | 'rut' | 'motivo', string>>

/** Datos del paciente que se piden antes de grabar la consulta. */
export default function DatosPaciente({ abierto, inicial, alGuardar, alCerrar }: Props) {
  const dialogo = useRef<HTMLDialogElement>(null)
  const [ficha, setFicha] = useState<FichaPaciente>(inicial ?? FICHA_VACIA)
  const [errores, setErrores] = useState<Errores>({})
  const [hoy] = useState(() => new Date().toLocaleDateString('sv-SE'))
  const editando = inicial !== null

  useEffect(() => {
    const d = dialogo.current
    if (!d) return
    if (abierto && !d.open) d.showModal()
    else if (!abierto && d.open) d.close()
  }, [abierto])

  const cambiar = (campo: keyof FichaPaciente, valor: string) => {
    setFicha((f) => ({ ...f, [campo]: valor }))
    if (campo in errores) setErrores((e) => ({ ...e, [campo]: undefined }))
  }

  function alEnviar(e: FormEvent) {
    e.preventDefault()
    const nuevos: Errores = {}
    if (!ficha.nombre.trim()) nuevos.nombre = 'Ingresa el nombre del paciente.'
    if (ficha.rut.trim() && !validarRut(ficha.rut)) nuevos.rut = 'El RUT no es válido.'
    if (!ficha.motivo) nuevos.motivo = 'Elige el motivo de la consulta.'
    setErrores(nuevos)
    if (Object.keys(nuevos).length) return
    alGuardar({ ...ficha, nombre: ficha.nombre.trim().replace(/\s+/g, ' '), alergias: ficha.alergias.trim() })
  }

  const sinAlergias = ficha.alergias === SIN_ALERGIAS

  return (
    <dialog ref={dialogo} className="finalizar" onClose={alCerrar} aria-labelledby="paciente-titulo">
      <form onSubmit={alEnviar} noValidate>
        <header className="finalizar-cabecera">
          <h2 id="paciente-titulo">{editando ? 'Datos del paciente' : 'Nueva consulta'}</h2>
          <button type="button" className="escala-quitar" aria-label="Cerrar" onClick={alCerrar}>
            ×
          </button>
        </header>

        <div className="finalizar-cuerpo">
          {!editando && <p className="paciente-bajada">Antes de grabar, ingresa los datos del paciente.</p>}
          <div className="finalizar-campos">
            <label className={`campo finalizar-ancho ${errores.nombre ? 'con-error' : ''}`}>
              <span className="campo-etiqueta">Nombre completo *</span>
              <input
                type="text"
                value={ficha.nombre}
                autoComplete="off"
                autoFocus
                onChange={(e) => cambiar('nombre', e.target.value)}
                aria-invalid={Boolean(errores.nombre)}
              />
              {errores.nombre && <span className="campo-error">{errores.nombre}</span>}
            </label>
            <label className={`campo ${errores.rut ? 'con-error' : ''}`}>
              <span className="campo-etiqueta">RUT</span>
              <input
                type="text"
                placeholder="12.345.678-5"
                value={ficha.rut}
                autoComplete="off"
                onChange={(e) => cambiar('rut', formatearRut(e.target.value))}
                aria-invalid={Boolean(errores.rut)}
              />
              {errores.rut && <span className="campo-error">{errores.rut}</span>}
            </label>
            <label className="campo">
              <span className="campo-etiqueta">Fecha de nacimiento</span>
              <input
                type="date"
                value={ficha.nacimiento}
                max={hoy}
                onChange={(e) => cambiar('nacimiento', e.target.value)}
              />
            </label>
            <label className="campo">
              <span className="campo-etiqueta">Sexo</span>
              <select value={ficha.sexo} onChange={(e) => cambiar('sexo', e.target.value)}>
                <option value="">Sin especificar</option>
                <option>Femenino</option>
                <option>Masculino</option>
                <option>Intersexual</option>
              </select>
            </label>
            <label className={`campo ${errores.motivo ? 'con-error' : ''}`}>
              <span className="campo-etiqueta">Motivo de la consulta *</span>
              <select
                value={ficha.motivo}
                onChange={(e) => cambiar('motivo', e.target.value)}
                aria-invalid={Boolean(errores.motivo)}
              >
                <option value="" disabled>
                  Selecciona…
                </option>
                {MOTIVOS_CONSULTA.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
              {errores.motivo && <span className="campo-error">{errores.motivo}</span>}
            </label>
            <div className="campo finalizar-ancho">
              <label className="campo-etiqueta" htmlFor="paciente-alergias">
                Alergias
              </label>
              <input
                id="paciente-alergias"
                type="text"
                placeholder="Ej: Penicilina, AINES, látex"
                value={sinAlergias ? '' : ficha.alergias}
                disabled={sinAlergias}
                autoComplete="off"
                onChange={(e) => cambiar('alergias', e.target.value)}
              />
              <label className="paciente-check">
                <input
                  type="checkbox"
                  checked={sinAlergias}
                  onChange={(e) => cambiar('alergias', e.target.checked ? SIN_ALERGIAS : '')}
                />
                Sin alergias conocidas
              </label>
            </div>
          </div>
        </div>

        <footer className="finalizar-acciones">
          <button type="button" className="boton-volver" onClick={alCerrar}>
            {editando ? 'Cancelar' : 'Volver'}
          </button>
          <button type="submit" className="boton-registro">
            {editando ? 'Guardar' : 'Continuar a la grabación'}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
