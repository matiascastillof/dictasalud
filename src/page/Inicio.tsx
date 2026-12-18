import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { PLANES } from '../data/planes'
import '../css/Inicio.css'
import { solicitarDemo } from '../services/demo'
import { ESCALAS, formatearTotal } from '../data/escalas'

type Seccion = { titulo: string; texto: string }

// Nota clínica de ejemplo que se "transcribe" desde el audio. Los términos entre [[ ]]
// se resaltan en la demo.
const NOTA_CLINICA: Seccion[] = [
  {
    titulo: 'Motivo de consulta',
    texto:
      'Paciente de [[72 años]], sexo femenino, llega a la consulta por [[dolor torácico]] opresivo de 2 días de evolución, intensidad [[EVA 6/10]], asociado a [[palpitaciones]] y disnea de esfuerzo.',
  },
  {
    titulo: 'Antecedentes',
    texto:
      '[[Hipertensión arterial]] y [[diabetes mellitus tipo 2]], en tratamiento con [[losartán 50 mg]] c/24 h y [[metformina 850 mg]] c/12 h.',
  },
  {
    titulo: 'Examen físico',
    texto: 'PA [[150/90 mmHg]], FC [[112 lpm]] irregular, SatO₂ 95 %. ECG con [[fibrilación auricular]] de respuesta rápida.',
  },
]

// Escala del proyecto que se completa a partir de la nota (la misma que usa la consulta).
const ESCALA_DEMO = ESCALAS.find((e) => e.id === 'cha2ds2vasc')!
const RESPUESTAS_DEMO: Record<string, number> = { icc: 0, hta: 1, edad: 1, dm: 1, acv: 0, vascular: 0, sexo: 1 }
// Nombres abreviados para que la tabla quepa en la demo.
const NOMBRES_CORTOS: Record<string, string> = {
  icc: 'Insuficiencia cardíaca',
  acv: 'ACV / AIT previo',
  vascular: 'Enfermedad vascular',
}
const FILAS_DEMO = ESCALA_DEMO.items.map((item) => {
  const opcion = item.opciones.find((o) => o.puntos === RESPUESTAS_DEMO[item.id]) ?? item.opciones[0]
  return { id: item.id, nombre: NOMBRES_CORTOS[item.id] ?? item.nombre, respuesta: opcion.texto, puntos: opcion.puntos }
})
const TOTAL_DEMO = FILAS_DEMO.reduce((n, f) => n + f.puntos, 0)
const RESULTADO_DEMO = ESCALA_DEMO.interpretar(TOTAL_DEMO, RESPUESTAS_DEMO)

// Alturas fijas de la forma de onda del audio (0 a 1).
const ONDA = Array.from({ length: 48 }, (_, i) => 0.25 + 0.75 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.45)))
const DURACION_AUDIO = 204 // segundos (03:24)

const reloj = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`

const ANIO = new Date().getFullYear()

const textoPlano =(t: string) => t.replace(/\[\[|\]\]/g, '')

function Resaltado({ texto, hasta }: { texto: string; hasta: number }) {
  // Recorre el texto con marcas y corta en `hasta` caracteres visibles.
  const partes = texto.split(/(\[\[.*?\]\])/g).map((p) => {
    const esTermino = p.startsWith('[[')
    return { esTermino, limpio: esTermino ? p.slice(2, -2) : p }
  })
  const inicios = partes.map((_, i) =>
    partes.slice(0, i).reduce((n, p) => n + p.limpio.length, 0),
  )
  return (
    <>
      {partes.map(({ esTermino, limpio }, i) => {
        const restante = hasta - inicios[i]
        if (restante <= 0) return null
        const visible = limpio.slice(0, restante)
        return esTermino ? (
          <mark key={i} className="termino">
            {visible}
          </mark>
        ) : (
          <span key={i}>{visible}</span>
        )
      })}
    </>
  )
}

function DemoTranscripcion() {
  const reducido =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const total = NOTA_CLINICA.reduce((n, l) => n + textoPlano(l.texto).length, 0)
  const [chars, setChars] = useState(reducido ? total : 0)
  const terminado = chars >= total
  const progreso = Math.min(1, chars / total)

  useEffect(() => {
    if (reducido) return
    if (terminado) {
      const t = setTimeout(() => setChars(0), 7000)
      return () => clearTimeout(t)
    }
    const t = setTimeout(() => setChars((c) => c + 2), 28)
    return () => clearTimeout(t)
  }, [chars, terminado, reducido])

  const secciones = NOTA_CLINICA.map((l, i) => {
    const largo = textoPlano(l.texto).length
    const previo = NOTA_CLINICA.slice(0, i).reduce((n, x) => n + textoPlano(x.texto).length, 0)
    const visibles = Math.max(0, Math.min(largo, chars - previo))
    return { ...l, visibles, largo }
  }).filter((l) => l.visibles > 0)

  // Las filas de la escala se completan a medida que avanza la transcripción.
  const filasListas = terminado ? FILAS_DEMO.length : Math.floor(Math.max(0, progreso - 0.3) / 0.65 * FILAS_DEMO.length)

  return (
    <div className="demo" aria-label="Demostración: transcripción de un audio de consulta a una nota clínica">
      <div className="demo-barra">
        <span className={`demo-play ${terminado ? 'pausa' : ''}`} aria-hidden="true">
          <svg viewBox="0 0 24 24">{terminado ? <path d="M8 5v14l11-7z" /> : <path d="M8 5h3v14H8zM13 5h3v14h-3z" />}</svg>
        </span>
        <div className="demo-audio">
          <div className="demo-audio-info">
            <strong>consulta-dolor-toracico.m4a</strong>
            <span className={`grabando ${terminado ? 'pausa' : ''}`}>
              <span className="punto" /> {terminado ? 'Transcripción completa' : 'Transcribiendo audio…'}
            </span>
          </div>
          <div className="demo-onda" aria-hidden="true">
            {ONDA.map((h, i) => (
              <span key={i} className={i / ONDA.length < progreso ? 'sonado' : ''} style={{ height: `${h * 100}%` }} />
            ))}
          </div>
        </div>
        <span className="demo-tiempo">
          {reloj(progreso * DURACION_AUDIO)} / {reloj(DURACION_AUDIO)}
        </span>
      </div>

      <div className="demo-cuerpo">
        <div className="transcripcion">
          <p className="etiqueta">Nota clínica</p>
          {secciones.map((l, i) => (
            <div key={i} className="nota-seccion">
              <strong>{l.titulo}</strong>
              <p>
                <Resaltado texto={l.texto} hasta={l.visibles} />
                {l.visibles < l.largo && <span className="cursor" />}
              </p>
            </div>
          ))}
        </div>

        <div className="nota">
          <p className="etiqueta">Escala clínica</p>
          <table className="demo-escala">
            <caption>{ESCALA_DEMO.nombre}</caption>
            <thead>
              <tr>
                <th>Parámetro</th>
                <th>Respuesta</th>
                <th>Pts</th>
              </tr>
            </thead>
            <tbody>
              {FILAS_DEMO.map((f, i) => (
                <tr key={f.id} className={i < filasListas ? 'lista' : ''}>
                  <td>{f.nombre}</td>
                  <td>{i < filasListas ? f.respuesta : '—'}</td>
                  <td>{i < filasListas ? f.puntos : ''}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className={terminado ? 'lista' : ''}>
              <tr>
                <th colSpan={2}>Total</th>
                <th>{terminado ? formatearTotal(ESCALA_DEMO, TOTAL_DEMO) : '…'}</th>
              </tr>
            </tfoot>
          </table>
          <p className={`demo-resultado ${RESULTADO_DEMO.nivel} ${terminado ? 'lista' : ''}`}>
            {RESULTADO_DEMO.texto}
          </p>
        </div>
      </div>
    </div>
  )
}

const PASOS = [
  {
    n: '01',
    titulo: 'Dicta tu nota con tus palabras',
    texto: 'Presiona el micrófono desde el computador o el celular y dicta. Al terminar, presiona «Realizar transcripción»: el texto aparece listo para revisar y corregir.',
  },
  {
    n: '02',
    titulo: 'Elige el motivo y agrega escalas clínicas',
    texto: 'Selecciona el motivo de consulta y completa escalas como Glasgow, PHQ-9 o CHA₂DS₂-VASc: el puntaje y su interpretación se calculan solos.',
  },
  {
    n: '03',
    titulo: 'Descarga el informe listo para entregar',
    texto: 'Genera el informe en PDF o Word con el logo de tu lugar de trabajo, o cópialo con un clic a tu ficha clínica.',
  },
]

const FUNCIONES = [
  {
    icono: 'M12 3v10m0 0a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v4a3 3 0 0 0 3 3Zm-6-3a6 6 0 0 0 12 0M12 16v5m-3 0h6',
    titulo: 'Dicta y transcribe',
    texto: 'Dicta tu nota, pausa y retoma cuando quieras. Al terminar, presiona «Realizar transcripción» y corrige el texto si hace falta.',
  },
  {
    icono: 'M8 4h8l3 3v13H5V4h3Zm0 6h8m-8 4h8m-8 4h5',
    titulo: 'Informe en PDF o Word',
    texto: 'Un informe ordenado con motivo de consulta, transcripción y escalas, con el logo de tu lugar de trabajo.',
  },
  {
    icono: 'M4 7h16M4 12h10M4 17h6m9-4 2 2-4 4-2-2 4-4Z',
    titulo: 'Escalas clínicas integradas',
    texto: 'Glasgow, PHQ-9, CHA₂DS₂-VASc, Barthel y más: respondes en pantalla y el puntaje con su interpretación se calcula solo.',
  },
  {
    icono: 'M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3Zm-3 9 2 2 4-4',
    titulo: 'Privacidad del paciente',
    texto: 'No pedimos datos personales del paciente y la grabación no se guarda en nuestros servidores: queda solo en tu navegador.',
  },
  {
    icono: 'M7 8h10M7 12h6m-9 8 3-3h11a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14Z',
    titulo: 'Tus lugares de trabajo',
    texto: 'Guarda los centros donde atiendes y elige en cuál estás: el informe sale con el nombre y el logo de ese lugar.',
  },
  {
    icono: 'M12 7v5l3 2m6-2a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
    titulo: 'Menos tiempo escribiendo',
    texto: 'Mira a tu paciente mientras hablas: el texto se va escribiendo y tú solo lo revisas y corriges.',
  },
]

const ESPECIALIDADES = [
  'Medicina general',
  'Cardiología',
  'Pediatría',
  'Psiquiatría',
  'Traumatología',
  'Ginecología',
  'Medicina interna',
  'Kinesiología',
  'Nutrición',
  'Urgencias',
]

const PREGUNTAS = [
  {
    p: '¿Se graba al paciente?',
    r: 'No. Dictasalud no graba la consulta. Tú dictas la nota con tus propias palabras al terminar la transcripción, como lo harías con una grabadora de voz. La conversación con el paciente no queda registrada.',
  },
  {
    p: '¿Qué tan preciso es con términos médicos?',
    r: 'Usa reconocimiento de voz general en español, no un transcriptor especializado en medicina. Entiende bien el lenguaje habitual, pero puede equivocarse con nombres de fármacos, dosis o siglas. Por eso el texto siempre es editable: revísalo y corrígelo antes de descargar el informe. Dictar pausado y pronunciar con claridad las dosis ayuda mucho.',
  },
  {
    p: '¿Qué pasa con el audio de mi dictado?',
    r: 'Se usa solo para convertirlo en texto. Dictasalud no guarda el audio ni la transcripción en sus servidores, y se descarta al iniciar otro dictado o cerrar la página.',
  },
  {
    p: '¿Dictasalud guarda datos de mis pacientes?',
    r: 'No guardamos fichas medicas de los pacientes. El informe se genera en tu navegador y lo descargas en PDF o Word: la información queda en tu documento y en el sistema que uses en tu lugar de trabajo.',
  },
  {
    p: '¿Funciona con mi ficha clínica?',
    r: 'Sí, de forma sencilla: copias la nota con un clic y la pegas en cualquier sistema de ficha electrónica, o adjuntas el informe descargado.',
  },
  {
    p: '¿Reemplaza mi criterio clínico?',
    r: 'No. Dictasalud ordena lo que dictas y calcula las escalas que respondes; la interpretación y las decisiones clínicas son siempre del profesional.',
  },
]

function FormularioDemo() {
  const [correo, setCorreo] = useState('')
  const [estado, setEstado] = useState<'inactivo' | 'enviando' | 'enviado' | 'error'>('inactivo')

  if (estado === 'enviado') {
    return <p className="cta-mensaje">¡Gracias! Te contactaremos pronto a {correo}.</p>
  }

  return (
    <>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          setEstado('enviando')
          try {
            await solicitarDemo(correo)
            setEstado('enviado')
          } catch {
            setEstado('error')
          }
        }}
      >
        <input
          type="email"
          required
          placeholder="tu@correo.com"
          aria-label="Correo electrónico"
          value={correo}
          onChange={(e) => setCorreo(e.target.value)}
          disabled={estado === 'enviando'}
        />
        <button className="boton" type="submit" disabled={estado === 'enviando'}>
          {estado === 'enviando' ? 'Enviando…' : 'Solicitar demo'}
        </button>
      </form>
      {estado === 'error' && (
        <p className="cta-mensaje" role="alert">
          No pudimos enviar tu solicitud. Inténtalo de nuevo o escríbenos a ventas@dictasalud.com.
        </p>
      )}
    </>
  )
}

export default function Inicio() {
  // Llega aquí después de eliminar la cuenta desde el perfil.
  const [cuentaEliminada] = useState(() => new URLSearchParams(window.location.search).get('cuenta') === 'eliminada')
  useEffect(() => {
    if (cuentaEliminada) window.history.replaceState(null, '', '/')
  }, [cuentaEliminada])

  return (
    <div className="inicio">
      {cuentaEliminada && (
        <p className="aviso-cuenta-eliminada" role="status">
          Tu cuenta fue eliminada y tus datos se borraron de Dictasalud. Gracias por habernos acompañado.
        </p>
      )}

      <section className="hero">
        <div className="hero-texto">
          <span className="pildora">Transcripción de audio para profesionales de la salud</span>
          <h1>
            Tú atiendes al paciente.
            <br />
            <em>Dictasalud escribe la ficha.</em>
          </h1>
          <p className="bajada">
            Dicta tu nota, obtén la transcripción al terminar, agrega escalas clínicas y descarga un informe en PDF
            o Word listo para entregar.
          </p>
          <div className="acciones">
            <Link className="boton" to="/registro">
              Probar gratis
            </Link>
            <a className="boton boton-secundario" href="#como-funciona">
              Ver cómo funciona
            </a>
          </div>
          <ul className="garantias">
            <li>En español</li>
            <li>Conexión cifrada</li>
            <li>Sin instalar nada</li>
          </ul>
        </div>
        <DemoTranscripcion />
      </section>

      <section className="cifras" aria-label="Dictasalud en cifras">
        <div>
          <strong>13</strong>
          <span>profesiones de la salud</span>
        </div>
        <div>
          <strong>PDF y Word</strong>
          <span>con el logo de tu lugar de trabajo</span>
        </div>
        <div>
          <strong>13</strong>
          <span>escalas clínicas integradas</span>
        </div>
      </section>

      <section id="como-funciona" className="seccion">
        <p className="sobretitulo">Cómo funciona</p>
        <h2>De la voz a la ficha clínica en tres pasos</h2>
        <div className="pasos">
          {PASOS.map((p) => (
            <article key={p.n} className="paso">
              <span className="paso-n">{p.n}</span>
              <h3>{p.titulo}</h3>
              <p>{p.texto}</p>
            </article>
          ))}
        </div>
        <aside className="aviso-ia" role="note">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 3 2 21h20L12 3Zm0 7v5m0 3v.01" />
          </svg>
          <div>
            <strong>La inteligencia artificial puede cometer errores.</strong>
            <p>
              Revisa siempre la transcripción y el informe antes de entregarlo o incorporarlo a la ficha clínica,
              sobre todo nombres de fármacos, dosis, cifras y diagnósticos. Tú eres responsable de su contenido.
            </p>
          </div>
        </aside>
      </section>

      <section id="funciones" className="seccion">
        <p className="sobretitulo">Funciones</p>
        <h2>Hecho para el trabajo clínico</h2>
        <div className="funciones">
          {FUNCIONES.map((f) => (
            <article key={f.titulo} className="funcion">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={f.icono} />
              </svg>
              <h3>{f.titulo}</h3>
              <p>{f.texto}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="seccion especialidades">
        <h2>Para cada especialidad</h2>
        <ul>
          {ESPECIALIDADES.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </section>

      <section id="planes" className="seccion planes">
        <p className="sobretitulo">Planes</p>
        <h2>Elige el plan que se ajusta a tu consulta</h2>
        <p className="planes-bajada">
          Compra un paquete de horas o suscríbete a 30 horas que se renuevan cada mes. Todos los planes incluyen conexión
          cifrada y acceso desde el navegador, sin instalar nada.
        </p>
        <div className="planes-lista">
          {PLANES.map((plan) => (
            <article key={plan.id} className={`plan ${plan.destacado ? 'destacado' : ''}`}>
              {plan.destacado && <span className="plan-etiqueta">{plan.destacado}</span>}
              <h3>{plan.nombre}</h3>
              <p className="plan-precio">
                <strong>{plan.precio}</strong>
                <span>{plan.periodo}</span>
              </p>
              <p className="plan-descripcion">{plan.descripcion}</p>
              <ul className="plan-beneficios">
                {plan.beneficios.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
              <Link
                className={`boton ${plan.destacado ? '' : 'boton-secundario'}`}
                to={`/registro?plan=${plan.id}`}
              >
                Elegir plan
              </Link>
            </article>
          ))}
        </div>
      </section>

      <section id="preguntas" className="seccion preguntas">
        <p className="sobretitulo">Preguntas frecuentes</p>
        <h2>Lo que nos preguntan los profesionales</h2>
        {PREGUNTAS.map((q) => (
          <details key={q.p}>
            <summary>{q.p}</summary>
            <p>{q.r}</p>
          </details>
        ))}
      </section>

      <section id="contacto" className="cta">
        <h2>Recupera el tiempo que hoy pasas escribiendo</h2>
        <p>Agenda una demostración de 15 minutos y prueba Dictasalud con tu propia consulta.</p>
        <FormularioDemo />
      </section>

      <footer className="pie">
        <span>© {ANIO} Dictasalud</span>
        <span>
          <Link to="/terminos">Términos de uso</Link> · <Link to="/privacidad">Política de privacidad</Link>
        </span>
      </footer>
    </div>
  )
}
