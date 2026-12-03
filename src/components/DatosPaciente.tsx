import { useEffect, useRef, useState, type FormEvent } from 'react'
import { MOTIVOS_CONSULTA, SIN_ALERGIAS } from '../data/motivos'
import { FICHA_VACIA, type FichaPaciente } from '../utils/documento'
import { formatearRut, validarRut } from '../utils/rut'
import { usePacienteGuardado, type BusquedaPaciente } from '../hooks/usePacienteGuardado'
import { MAX_INFORMES } from '../services/pacientes'

const fecha = (iso: string) =>
  new Date(iso).toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' })

/** Resultado de buscar al paciente por RUT. */
function EstadoBusqueda({ busqueda }: { busqueda: BusquedaPaciente }) {
  switch (busqueda.estado) {
    case 'sin-rut':
      return <p className="paciente-busqueda">Ingresa el RUT para ver si el paciente tiene informes anteriores.</p>
    case 'buscando':
      return <p className="paciente-busqueda">Buscando informes anteriores…</p>
    case 'nuevo':
      return <p className="paciente-busqueda nuevo">Paciente nuevo: no tiene informes anteriores contigo.</p>
    case 'error':
      return <p className="paciente-busqueda error">{busqueda.mensaje}</p>
    case 'encontrado': {
      const { informes } = busqueda.paciente
      return (
        <p className="paciente-busqueda encontrado">
          <strong>Paciente registrado.</strong>{' '}
          {informes.length === 0
            ? 'Aún no tiene informes guardados.'
            : `${informes.length} ${informes.length === 1 ? 'informe anterior' : 'informes anteriores'} (último: ${fecha(informes[0].creado_en)}). Podrás verlos durante la consulta.`}
          {informes.length >= MAX_INFORMES && ` Al guardar este se reemplazará el más antiguo.`}
        </p>
      )
    }
  }
}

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
  // Campos completados desde la ficha guardada, para quitarlos si se cambia el RUT.
  const autocompletado = useRef<Partial<FichaPaciente>>({})

  // Paciente ya atendido: completa los campos vacíos con sus datos guardados.
  const { busqueda } = usePacienteGuardado(ficha.rut, (p) => {
    const guardados: Partial<FichaPaciente> = {
      nombre: p.nombre,
      nacimiento: p.nacimiento ?? '',
      sexo: p.sexo,
      alergias: p.alergias,
    }
    const puestos: Partial<FichaPaciente> = {}
    for (const [campo, valor] of Object.entries(guardados) as [keyof FichaPaciente, string][]) {
      if (!ficha[campo].trim() && valor) puestos[campo] = valor
    }
    autocompletado.current = puestos
    setFicha((f) => ({ ...f, ...puestos }))
    setErrores((e) => ({ ...e, nombre: undefined }))
  })

  useEffect(() => {
    const d = dialogo.current
    if (!d) return
    if (abierto && !d.open) d.showModal()
    else if (!abierto && d.open) d.close()
  }, [abierto])

  const cambiar = (campo: keyof FichaPaciente, valor: string) => {
    // Otro RUT es otro paciente: se borran los datos que venían del anterior.
    const quitar = campo === 'rut' && valor !== ficha.rut ? autocompletado.current : {}
    if (campo === 'rut' && valor !== ficha.rut) autocompletado.current = {}
    setFicha((f) => {
      const nueva = { ...f, [campo]: valor }
      for (const [c, v] of Object.entries(quitar) as [keyof FichaPaciente, string][]) {
        if (nueva[c] === v) nueva[c] = ''
      }
      return nueva
    })
    if (campo in errores) setErrores((e) => ({ ...e, [campo]: undefined }))
  }

  function alEnviar(e: FormEvent) {
    e.preventDefault()
    const nuevos: Errores = {}
    if (!ficha.nombre.trim()) nuevos.nombre = 'Ingresa el nombre del paciente.'
    if (!ficha.rut.trim()) nuevos.rut = 'Ingresa el RUT del paciente.'
    else if (!validarRut(ficha.rut)) nuevos.rut = 'El RUT no es válido.'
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
            <label className={`campo finalizar-ancho ${errores.rut ? 'con-error' : ''}`}>
              <span className="campo-etiqueta">RUT *</span>
              <input
                type="text"
                inputMode="text"
                placeholder="12.345.678-5"
                value={ficha.rut}
                autoComplete="off"
                autoFocus
                onChange={(e) => cambiar('rut', formatearRut(e.target.value))}
                aria-invalid={Boolean(errores.rut)}
                aria-describedby="paciente-busqueda"
              />
              {errores.rut && <span className="campo-error">{errores.rut}</span>}
            </label>
            <div id="paciente-busqueda" className="finalizar-ancho" aria-live="polite">
              <EstadoBusqueda busqueda={busqueda} />
            </div>
            <label className={`campo finalizar-ancho ${errores.nombre ? 'con-error' : ''}`}>
              <span className="campo-etiqueta">Nombre completo *</span>
              <input
                type="text"
                value={ficha.nombre}
                autoComplete="off"
                onChange={(e) => cambiar('nombre', e.target.value)}
                aria-invalid={Boolean(errores.nombre)}
              />
              {errores.nombre && <span className="campo-error">{errores.nombre}</span>}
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
