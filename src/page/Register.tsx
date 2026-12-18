import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import '../css/Register.css'
import { REGIONES } from '../data/regiones'
import { ESPECIALIDADES, OTRA, PROFESIONES, type Profesion } from '../data/especialidades'
import { formatearRut, limpiarRut, validarRut } from '../utils/rut'
import { capitalizar } from '../utils/texto'
import {
  ErrorRegistro,
  leerFichaPendiente,
  registrarProfesional,
  type ResultadoRegistro,
} from '../services/profesionales'
import { useSesion } from '../hooks/useSesion'
import NuevaContrasena from '../components/NuevaContrasena'
import ConfirmarCodigo from '../components/ConfirmarCodigo'
import { iniciarSesion } from '../services/auth'
import { validarConfirmacion, validarContrasena } from '../utils/contrasena'
import { PLANES, esPlanId, type PlanId } from '../data/planes'

export type DatosRegistro = {
  nombre: string
  apellidos: string
  rut: string
  correo: string
  contrasena: string
  confirmacion: string
  profesion: Profesion | ''
  especialidad: string
  especialidadOtra: string
  region: string
  comuna: string
  plan: PlanId | ''
}

const VACIO: DatosRegistro = {
  nombre: '',
  apellidos: '',
  rut: '',
  correo: '',
  contrasena: '',
  confirmacion: '',
  profesion: '',
  especialidad: '',
  especialidadOtra: '',
  region: '',
  comuna: '',
  plan: '',
}

type Errores = Partial<Record<keyof DatosRegistro, string>>

const SOLO_NOMBRE = /^[\p{L}' -]+$/u
// Acepta cualquier dominio.
const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

const ordenar = (lista: string[]) => [...lista].sort((a, b) => a.localeCompare(b, 'es'))

function validarNombre(v: string, campo: string) {
  const t = v.trim()
  if (!t) return `Ingresa tu ${campo}.`
  if (t.length < 2) return `Tu ${campo} debe tener al menos 2 letras.`
  if (!SOLO_NOMBRE.test(t)) return `Tu ${campo} solo puede contener letras.`
}

type Paso = {
  id: string
  titulo: string
  bajada: string
  validar: (d: DatosRegistro) => Errores
}

const PASOS: Paso[] = [
  {
    id: 'nombre',
    titulo: '¿Cómo te llamas?',
    bajada: 'Así aparecerá tu nombre en las notas clínicas que generes.',
    validar: (d) => ({
      nombre: validarNombre(d.nombre, 'nombre'),
      apellidos: validarNombre(d.apellidos, 'apellido'),
    }),
  },
  {
    id: 'rut',
    titulo: '¿Cuál es tu RUT?',
    bajada: 'Lo usamos para validar tu identidad como profesional de la salud.',
    validar: (d) => ({
      rut: !d.rut ? 'Ingresa tu RUT.' : !validarRut(d.rut) ? 'El RUT no es válido. Revisa el dígito verificador.' : undefined,
    }),
  },
  {
    id: 'correo',
    titulo: 'Crea tu acceso',
    bajada: 'Con este correo y contraseña iniciarás sesión en Dictasalud.',
    validar: (d) => ({
      correo: !d.correo.trim()
        ? 'Ingresa tu correo electrónico.'
        : !CORREO.test(d.correo.trim())
          ? 'Revisa el formato del correo (ej: nombre@dominio.cl).'
          : undefined,
      contrasena: validarContrasena(d.contrasena, d.correo),
      confirmacion: validarConfirmacion(d.contrasena, d.confirmacion),
    }),
  },
  {
    id: 'profesion',
    titulo: '¿Cuál es tu profesión?',
    bajada: 'Adaptamos el vocabulario y las plantillas a tu rol.',
    validar: (d) => ({ profesion: d.profesion ? undefined : 'Selecciona una opción.' }),
  },
  {
    id: 'especialidad',
    titulo: '¿En qué área te especializas?',
    bajada: 'Elige el área en la que trabajas principalmente.',
    validar: (d) => ({
      especialidad: !d.especialidad
        ? 'Selecciona un área.'
        : d.especialidad === OTRA && !d.especialidadOtra.trim()
          ? 'Escribe tu área de especialización.'
          : undefined,
    }),
  },
  {
    id: 'ubicacion',
    titulo: '¿Dónde trabajas?',
    bajada: 'Indica la región y comuna de tu lugar de trabajo principal.',
    validar: (d) => ({
      region: d.region ? undefined : 'Selecciona una región.',
      comuna: d.comuna ? undefined : 'Selecciona una comuna.',
    }),
  },
  {
    id: 'plan',
    titulo: 'Elige tu plan',
    bajada: 'Escoge cómo quieres usar Dictasalud. Podrás cambiarlo más adelante.',
    validar: (d) => ({ plan: d.plan ? undefined : 'Selecciona un plan.' }),
  },
  {
    id: 'resumen',
    titulo: 'Revisa tus datos',
    bajada: 'Confirma que todo esté correcto antes de crear tu cuenta.',
    validar: () => ({}),
  },
]

const limpiarErrores = (e: Errores): Errores =>
  Object.fromEntries(Object.entries(e).filter(([, v]) => v)) as Errores

function Campo({
  etiqueta,
  error,
  ayuda,
  children,
}: {
  etiqueta: string
  error?: string
  ayuda?: string
  children: ReactNode
}) {
  return (
    <label className={`campo ${error ? 'con-error' : ''}`}>
      <span className="campo-etiqueta">{etiqueta}</span>
      {children}
      {error ? (
        <span className="campo-error" role="alert">
          {error}
        </span>
      ) : (
        ayuda && <span className="campo-ayuda">{ayuda}</span>
      )}
    </label>
  )
}

const ICONOS: Record<Profesion, string> = {
  medico: 'M6 3v5a4 4 0 0 0 8 0V3M10 12v2a6 6 0 0 0 12 0v-1m0 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z',
  odontologo:
    'M7.5 3C5 3 3.5 5 3.5 7.5c0 2.5 1.2 3.8 1.7 6.3L6.3 20c.2 1.1 1.7 1.2 2 .1l1.2-4.6c.4-1.6 2.6-1.6 3 0l1.2 4.6c.3 1.1 1.8 1 2-.1l1.1-6.2c.5-2.5 1.7-3.8 1.7-6.3C18.5 5 17 3 14.5 3c-1.4 0-2.1.8-3 .8S8.9 3 7.5 3Z',
  enfermero:
    'M12 21s-7-4.5-7-11a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 6.5-7 11-7 11Zm0-11.5v5m-2.5-2.5h5',
  tens: 'M9 3h6v3H9zM7 4.5H5V21h14V4.5h-2M9 11h6M9 15h6M9 19h3',
  matrona: 'M12 3a3 3 0 1 1 0 6 3 3 0 0 1 0-6Zm-6 18c0-4 2.5-8 6-8s6 4 6 8M9.5 17.5h5',
  kinesiologo: 'M13 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4ZM8 21l3-7 3 3v4M7 12l3-3h4l3 3',
  nutricionista: 'M12 8c-4-3-8 0-7 5 1 4 4 8 7 6 3 2 6-2 7-6 1-5-3-8-7-5Zm0 0c0-2 1-4 3-5',
  psicologo: 'M12 3a7 7 0 0 0-7 7c0 2.2 1 3.7 2 5v6h7v-3h2a2 2 0 0 0 2-2v-3l2-1-2-3a7 7 0 0 0-6-6Z',
  fonoaudiologo: 'M8 9a4 4 0 1 1 8 0c0 2-1.5 2.5-2.5 4S13 16 11 17a2 2 0 0 1-3-2M19 5a8 8 0 0 1 0 8',
  tecnologo: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M7.5 15h9',
  terapeuta: 'M7 21v-6l-2-3 3-5 3 2h3l2-3M16 21v-5l2-2M13 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z',
  quimico: 'M9 3h6v4a6 6 0 1 1-6 0V3Zm-1 11h8',
  podologo: 'M8 21c-2 0-3-2-2-5l2-6c1-3 4-4 6-2s2 5 1 8-3 5-7 5ZM15 4h.01M18 6h.01M19 9h.01',
}

export default function Register({
  alEnviar,
}: {
  alEnviar?: (datos: DatosRegistro) => Promise<ResultadoRegistro>
}) {
  const { usuario } = useSesion()
  const navigate = useNavigate()
  // Si llegó desde "Elegir plan" en la página de inicio, el plan ya viene marcado.
  const [datos, setDatos] = useState<DatosRegistro>(() => {
    const plan = new URLSearchParams(window.location.search).get('plan')
    return { ...VACIO, plan: esPlanId(plan) ? plan : '' }
  })
  const [pasoId, setPasoId] = useState(PASOS[0].id)
  const [errores, setErrores] = useState<Errores>({})
  const [busqueda, setBusqueda] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [listo, setListo] = useState(false)
  const [errorEnvio, setErrorEnvio] = useState<{ mensaje: string; paso?: string } | null>(null)
  const slidesRef = useRef<(HTMLDivElement | null)[]>([])

  // Si ya inició sesión (por ejemplo con Google), no se piden correo ni contraseña.
  const pasos = useMemo(
    () => (usuario ? PASOS.filter((p) => p.id !== 'correo') : PASOS),
    [usuario],
  )
  const paso = Math.max(0, pasos.findIndex((p) => p.id === pasoId))
  const actual = pasos[paso]
  const esUltimo = paso === pasos.length - 1

  // Con sesión iniciada, completa el correo y los datos que ya conocemos (una vez por usuario):
  // los que llenó antes en este navegador o, si entró con Google, su nombre.
  const [prellenadoPara, setPrellenadoPara] = useState<string | null>(null)
  if (usuario && prellenadoPara !== usuario.id) {
    setPrellenadoPara(usuario.id)
    const pendiente = leerFichaPendiente(usuario.email)
    setDatos((d) => ({
      ...d,
      ...(pendiente ? { ...pendiente, especialidadOtra: '' } : {}),
      plan: d.plan || (esPlanId(pendiente?.plan) ? pendiente.plan : ''),
      profesion: (pendiente?.profesion as DatosRegistro['profesion'] | undefined) ?? d.profesion,
      correo: usuario.email || d.correo,
      nombre: d.nombre || pendiente?.nombre || usuario.nombre || '',
      apellidos: d.apellidos || pendiente?.apellidos || usuario.apellidos || '',
    }))
  }

  const especialidades = useMemo(() => {
    if (!datos.profesion) return []
    const lista = ordenar(ESPECIALIDADES[datos.profesion])
    const q = busqueda
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
    const filtrada = q
      ? lista.filter((e) =>
          e.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').includes(q),
        )
      : lista
    return [...filtrada, OTRA]
  }, [datos.profesion, busqueda])

  const comunas = useMemo(
    () => ordenar(REGIONES.find((r) => r.nombre === datos.region)?.comunas ?? []),
    [datos.region],
  )

  // Al cambiar de paso, enfoca el primer campo de la nueva diapositiva.
  useEffect(() => {
    const slide = slidesRef.current[paso]
    const primero = slide?.querySelector<HTMLElement>('input, select, button.editar')
    const t = setTimeout(() => primero?.focus({ preventScroll: true }), 320)
    return () => clearTimeout(t)
  }, [paso])

  function cambiar<K extends keyof DatosRegistro>(campo: K, valor: DatosRegistro[K]) {
    setDatos((d) => {
      const nuevo = { ...d, [campo]: valor }
      if (campo === 'profesion' && valor !== d.profesion) {
        nuevo.especialidad = ''
        nuevo.especialidadOtra = ''
      }
      if (campo === 'region' && valor !== d.region) nuevo.comuna = ''
      return nuevo
    })
    if (campo === 'profesion') setBusqueda('')
    setErrores((e) => ({ ...e, [campo]: undefined }))
  }

  async function siguiente() {
    const e = limpiarErrores(actual.validar(datos))
    setErrores(e)
    if (Object.keys(e).length) return

    if (!esUltimo) {
      setPasoId(pasos[paso + 1].id)
      return
    }

    setEnviando(true)
    setErrorEnvio(null)
    try {
      const final = {
        ...datos,
        nombre: capitalizar(datos.nombre),
        apellidos: capitalizar(datos.apellidos),
        correo: datos.correo.trim().toLowerCase(),
        rut: limpiarRut(datos.rut),
      }
      const { requiereConfirmacion } = await (alEnviar ?? registrarProfesional)(final)
      if (requiereConfirmacion) setListo(true)
      else navigate('/app/perfil?bienvenida=1', { replace: true })
    } catch (err) {
      if (err instanceof ErrorRegistro) {
        // El correo y la contraseña se piden en el mismo paso.
        setErrorEnvio({ mensaje: err.message, paso: err.campo === 'contrasena' ? 'correo' : err.campo })
      } else {
        console.error(err)
        setErrorEnvio({ mensaje: 'No pudimos conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.' })
      }
    } finally {
      setEnviando(false)
    }
  }

  function irA(id: string) {
    setErrores({})
    setErrorEnvio(null)
    setPasoId(id)
  }

  const nombreProfesion = PROFESIONES.find((p) => p.id === datos.profesion)?.nombre
  const planElegido = PLANES.find((pl) => pl.id === datos.plan)
  const especialidadFinal =
    datos.especialidad === OTRA ? datos.especialidadOtra.trim() : datos.especialidad

  if (listo) {
    return (
      <div className="registro">
        <main className="registro-contenedor">
          <ConfirmarCodigo
            correo={datos.correo.trim().toLowerCase()}
            titulo={`¡Revisa tu correo, ${datos.nombre.trim()}!`}
            alConfirmar={async ({ requiereInicioSesion }) => {
              const correo = datos.correo.trim().toLowerCase()
              if (requiereInicioSesion) {
                // El inicio automático no resultó: se entra con la contraseña que acaba de crear,
                // sin pasar por la pantalla de inicio de sesión.
                try {
                  await iniciarSesion(correo, datos.contrasena)
                } catch {
                  navigate(`/login?motivo=confirmada&correo=${encodeURIComponent(correo)}`, { replace: true })
                  return
                }
              }
              navigate('/app/perfil?bienvenida=1', { replace: true })
            }}
          />
        </main>
      </div>
    )
  }

  const resumen: { etiqueta: string; valor: string; paso?: string }[] = [
    { etiqueta: 'Nombre', valor: `${datos.nombre.trim()} ${datos.apellidos.trim()}`, paso: 'nombre' },
    { etiqueta: 'RUT', valor: datos.rut, paso: 'rut' },
    // Con sesión de Google el correo viene de la cuenta y no se puede editar aquí.
    { etiqueta: 'Correo', valor: datos.correo.trim().toLowerCase(), paso: usuario ? undefined : 'correo' },
    { etiqueta: 'Profesión', valor: nombreProfesion ?? '', paso: 'profesion' },
    { etiqueta: 'Especialidad', valor: especialidadFinal, paso: 'especialidad' },
    { etiqueta: 'Ubicación', valor: `${datos.comuna}, ${datos.region}`, paso: 'ubicacion' },
    { etiqueta: 'Plan', valor: planElegido ? `${planElegido.nombre} · ${planElegido.precio}` : '', paso: 'plan' },
  ]

  return (
    <div className="registro">
      <main className="registro-contenedor">
        <div className="registro-tarjeta">
          <div className="progreso">
            <div className="progreso-texto">
              <span>
                Paso {paso + 1} de {pasos.length}
              </span>
              <span>{Math.round(((paso + 1) / pasos.length) * 100)}%</span>
            </div>
            <div
              className="progreso-barra"
              role="progressbar"
              aria-valuemin={1}
              aria-valuemax={pasos.length}
              aria-valuenow={paso + 1}
              aria-label="Progreso del registro"
            >
              <span style={{ width: `${((paso + 1) / pasos.length) * 100}%` }} />
            </div>
          </div>

          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault()
              siguiente()
            }}
          >
            <div className="slides">
              <div className="slides-pista" style={{ transform: `translateX(-${paso * 100}%)` }}>
                {pasos.map((p, i) => (
                  <div
                    key={p.id}
                    className="slide"
                    ref={(el) => {
                      slidesRef.current[i] = el
                    }}
                    inert={i !== paso}
                    aria-hidden={i !== paso}
                  >
                    <h1>{p.titulo}</h1>
                    <p className="slide-bajada">{p.bajada}</p>

                    {p.id === 'nombre' && (
                      <div className="campos">
                        <Campo etiqueta="Nombre" error={errores.nombre}>
                          <input
                            type="text"
                            autoComplete="given-name"
                            placeholder="Ej: Camila"
                            value={datos.nombre}
                            onChange={(e) => cambiar('nombre', e.target.value)}
                          />
                        </Campo>
                        <Campo etiqueta="Apellido(s)" error={errores.apellidos}>
                          <input
                            type="text"
                            autoComplete="family-name"
                            placeholder="Ej: Rojas Muñoz"
                            value={datos.apellidos}
                            onChange={(e) => cambiar('apellidos', e.target.value)}
                          />
                        </Campo>
                      </div>
                    )}

                    {p.id === 'rut' && (
                      <Campo
                        etiqueta="RUT"
                        error={errores.rut}
                        ayuda="Solo números y K. Los puntos y el guión se agregan solos."
                      >
                        <input
                          type="text"
                          inputMode="text"
                          autoComplete="off"
                          placeholder="12.345.678-9"
                          maxLength={12}
                          value={datos.rut}
                          onChange={(e) => cambiar('rut', formatearRut(e.target.value))}
                          onKeyDown={(e) => {
                            // Bloquea cualquier tecla de carácter que no sea número o K.
                            if (
                              e.key.length === 1 &&
                              !e.ctrlKey &&
                              !e.metaKey &&
                              !/[0-9kK]/.test(e.key)
                            ) {
                              e.preventDefault()
                            }
                          }}
                        />
                      </Campo>
                    )}

                    {p.id === 'correo' && (
                      <div className="campos">
                        <Campo etiqueta="Correo electrónico" error={errores.correo}>
                          <input
                            type="email"
                            inputMode="email"
                            autoComplete="email"
                            autoCapitalize="off"
                            spellCheck={false}
                            placeholder="nombre@dominio.cl"
                            value={datos.correo}
                            onChange={(e) => cambiar('correo', e.target.value)}
                          />
                        </Campo>
                        <NuevaContrasena
                          contrasena={datos.contrasena}
                          confirmacion={datos.confirmacion}
                          onContrasena={(v) => cambiar('contrasena', v)}
                          onConfirmacion={(v) => cambiar('confirmacion', v)}
                          errorContrasena={errores.contrasena}
                          errorConfirmacion={errores.confirmacion}
                        />
                      </div>
                    )}

                    {p.id === 'profesion' && (
                      <fieldset className="opciones opciones-profesion">
                        <legend className="sr-only">Profesión</legend>
                        {PROFESIONES.map((pr) => (
                          <label
                            key={pr.id}
                            className={`opcion ${datos.profesion === pr.id ? 'elegida' : ''}`}
                          >
                            <input
                              type="radio"
                              name="profesion"
                              value={pr.id}
                              checked={datos.profesion === pr.id}
                              onChange={() => cambiar('profesion', pr.id)}
                            />
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                              <path d={ICONOS[pr.id]} />
                            </svg>
                            <span>
                              <strong>{pr.nombre}</strong>
                              <small>{pr.detalle}</small>
                            </span>
                          </label>
                        ))}
                        {errores.profesion && (
                          <span className="campo-error" role="alert">
                            {errores.profesion}
                          </span>
                        )}
                      </fieldset>
                    )}

                    {p.id === 'especialidad' && (
                      <div className="campos">
                        <Campo etiqueta={`Buscar área${nombreProfesion ? ` · ${nombreProfesion}` : ''}`}>
                          <input
                            type="search"
                            placeholder="Ej: Cardiología"
                            value={busqueda}
                            onChange={(e) => setBusqueda(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
                          />
                        </Campo>
                        <fieldset className="lista-areas">
                          <legend className="sr-only">Área de especialización</legend>
                          {especialidades.map((esp) => (
                            <label
                              key={esp}
                              className={`area ${datos.especialidad === esp ? 'elegida' : ''}`}
                            >
                              <input
                                type="radio"
                                name="especialidad"
                                value={esp}
                                checked={datos.especialidad === esp}
                                onChange={() => cambiar('especialidad', esp)}
                              />
                              {esp}
                            </label>
                          ))}
                        </fieldset>
                        {datos.especialidad === OTRA && (
                          <Campo etiqueta="¿Cuál?" error={errores.especialidadOtra}>
                            <input
                              type="text"
                              placeholder="Escribe tu área"
                              value={datos.especialidadOtra}
                              onChange={(e) => cambiar('especialidadOtra', e.target.value)}
                            />
                          </Campo>
                        )}
                        {errores.especialidad && (
                          <span className="campo-error" role="alert">
                            {errores.especialidad}
                          </span>
                        )}
                      </div>
                    )}

                    {p.id === 'ubicacion' && (
                      <div className="campos">
                        <Campo etiqueta="Región" error={errores.region}>
                          <select
                            value={datos.region}
                            onChange={(e) => cambiar('region', e.target.value)}
                          >
                            <option value="" disabled>
                              Selecciona tu región
                            </option>
                            {REGIONES.map((r) => (
                              <option key={r.nombre} value={r.nombre}>
                                {r.nombre}
                              </option>
                            ))}
                          </select>
                        </Campo>
                        <Campo etiqueta="Comuna" error={errores.comuna}>
                          <select
                            value={datos.comuna}
                            disabled={!datos.region}
                            onChange={(e) => cambiar('comuna', e.target.value)}
                          >
                            <option value="" disabled>
                              {datos.region ? 'Selecciona tu comuna' : 'Primero elige una región'}
                            </option>
                            {comunas.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </Campo>
                      </div>
                    )}

                    {p.id === 'plan' && (
                      <fieldset className="opciones">
                        <legend className="sr-only">Plan</legend>
                        {PLANES.map((pl) => (
                          <label key={pl.id} className={`opcion opcion-plan ${datos.plan === pl.id ? 'elegida' : ''}`}>
                            <input
                              type="radio"
                              name="plan"
                              value={pl.id}
                              checked={datos.plan === pl.id}
                              onChange={() => cambiar('plan', pl.id)}
                            />
                            <span>
                              <strong>
                                {pl.nombre}
                                {pl.destacado && <em className="plan-insignia">{pl.destacado}</em>}
                              </strong>
                              <small>{pl.beneficios[0]}</small>
                            </span>
                            <span className="plan-valor">
                              <strong>{pl.precio}</strong>
                              <small>{pl.periodo}</small>
                            </span>
                          </label>
                        ))}
                        {errores.plan && (
                          <span className="campo-error" role="alert">
                            {errores.plan}
                          </span>
                        )}
                      </fieldset>
                    )}

                    {p.id === 'resumen' && (
                      <dl className="resumen">
                        {resumen.map((r) => (
                          <div key={r.etiqueta}>
                            <dt>{r.etiqueta}</dt>
                            <dd>{r.valor}</dd>
                            {r.paso ? (
                              <button type="button" className="editar" onClick={() => irA(r.paso!)}>
                                Editar
                              </button>
                            ) : (
                              <span />
                            )}
                          </div>
                        ))}
                      </dl>
                    )}

                    {p.id === 'resumen' && errorEnvio && (
                      <div className="registro-alerta" role="alert">
                        <p>{errorEnvio.mensaje}</p>
                        {errorEnvio.paso !== undefined && (
                          <button type="button" className="editar" onClick={() => irA(errorEnvio.paso!)}>
                            Corregir
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="registro-botones">
              {paso > 0 && (
                <button type="button" className="boton-volver" onClick={() => irA(pasos[paso - 1].id)}>
                  Atrás
                </button>
              )}
              <button type="submit" className="boton-registro" disabled={enviando}>
                {esUltimo ? (enviando ? 'Creando cuenta…' : 'Crear cuenta') : 'Continuar'}
              </button>
            </div>
          </form>
        </div>

        <p className="registro-login">
          ¿Ya tienes cuenta? <Link to="/login">Inicia sesión</Link>
        </p>
        <p className="registro-legal">
          Al registrarte aceptas los <Link to="/terminos" target="_blank">términos de uso</Link> y la{' '}
          <Link to="/privacidad" target="_blank">política de privacidad</Link> de Dictasalud.
        </p>
      </main>
    </div>
  )
}
