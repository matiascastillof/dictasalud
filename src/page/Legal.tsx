import { Link } from 'react-router-dom'
import type { ReactNode } from 'react'
import '../css/Register.css'
import '../css/Legal.css'

/**
 * Términos de uso y política de privacidad.
 * BORRADOR: debe revisarlo un abogado antes del lanzamiento. Completar los datos de EMPRESA.
 */
const EMPRESA = {
  razonSocial: '[Razón social de la empresa]',
  rut: '[RUT de la empresa]',
  domicilio: '[Domicilio legal]',
  correo: 'contacto@dictasalud.com',
}

const ACTUALIZACION = '18 de diciembre de 2026'

function Documento({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="registro legal">
      <main className="legal-contenedor">
        <article className="registro-tarjeta legal-documento">
          <p className="legal-sobretitulo">Dictasalud</p>
          <h1>{titulo}</h1>
          <p className="legal-fecha">Última actualización: {ACTUALIZACION}</p>
          {children}
          <p className="legal-volver">
            <Link to="/">← Volver al inicio</Link>
          </p>
        </article>
      </main>
    </div>
  )
}

export function Terminos() {
  return (
    <Documento titulo="Términos de uso">
      <p>
        Estos términos regulan el uso de Dictasalud (dictasalud.com), un servicio de {EMPRESA.razonSocial}, RUT{' '}
        {EMPRESA.rut}, con domicilio en {EMPRESA.domicilio}. Al crear una cuenta aceptas estos términos y la{' '}
        <Link to="/privacidad">política de privacidad</Link>.
      </p>

      <h2>1. Qué es Dictasalud</h2>
      <p>
        Dictasalud es una herramienta de apoyo a la documentación clínica: transcribe a texto lo que el profesional
        dicta o el audio que sube, permite agregar escalas clínicas y genera un informe en PDF o Word.
      </p>
      <p>
        Dictasalud <strong>no es un dispositivo médico</strong>, no diagnostica, no indica tratamientos y no
        reemplaza el criterio del profesional.
      </p>

      <h2>2. Quién puede usarlo</h2>
      <p>
        El servicio está dirigido a profesionales y técnicos de la salud. Al registrarte declaras que los datos que
        entregas (nombre, RUT, profesión y especialidad) son verdaderos. Eres responsable de mantener tu contraseña
        en reserva y de toda actividad realizada con tu cuenta.
      </p>

      <h2>3. Transcripción con inteligencia artificial</h2>
      <p>
        La transcripción usa reconocimiento de voz automático y <strong>puede cometer errores</strong>, en especial
        con nombres de fármacos, dosis, cifras, siglas y diagnósticos. Antes de entregar un informe o incorporarlo a
        una ficha clínica debes revisarlo y corregirlo. <strong>El contenido final de cada informe es
        responsabilidad exclusiva del profesional que lo emite.</strong>
      </p>

      <h2>4. Datos de pacientes</h2>
      <p>
        Respecto de los datos de tus pacientes, tú actúas como responsable de su tratamiento y Dictasalud como
        encargado. Debes contar con la base legal que corresponda para tratarlos, cumplir la normativa sobre
        derechos de los pacientes y ficha clínica, e incluir solo los datos necesarios para la atención.
      </p>

      <h2>5. Planes y minutos</h2>
      <p>
        Cada plan incluye una cantidad de minutos de transcripción. Los paquetes de horas se descuentan en total y
        el plan mensual se renueva al inicio de cada mes. Al agotarse los minutos no podrás transcribir hasta
        contratar un nuevo plan o hasta la renovación mensual. Los precios, la forma de pago, la renovación y las
        condiciones de término se informarán al momento de contratar.
      </p>

      <h2>6. Uso aceptable</h2>
      <p>
        No puedes usar Dictasalud para fines ilícitos, para intentar acceder a cuentas o datos de terceros, para
        interferir con el funcionamiento del servicio ni para cargar contenido que no tengas derecho a tratar.
        Podemos suspender cuentas que incumplan estos términos.
      </p>

      <h2>7. Disponibilidad y responsabilidad</h2>
      <p>
        Hacemos esfuerzos razonables para que el servicio esté disponible y funcione correctamente, pero puede
        tener interrupciones por mantenimiento o fallas. En la medida que lo permita la ley, Dictasalud no responde
        por daños derivados de errores de transcripción no revisados por el profesional, ni por el uso de los
        informes generados.
      </p>

      <h2>8. Eliminación de la cuenta</h2>
      <p>
        Puedes eliminar tu cuenta en cualquier momento desde <em>Mi perfil</em>. Tus datos se borran de forma
        definitiva y podrás volver a registrarte con el mismo correo si lo deseas.
      </p>

      <h2>9. Cambios a estos términos</h2>
      <p>
        Podemos actualizar estos términos. Si los cambios son importantes, te avisaremos por correo o en la
        plataforma antes de que entren en vigencia.
      </p>

      <h2>10. Ley aplicable y contacto</h2>
      <p>
        Estos términos se rigen por las leyes de la República de Chile. Para consultas escríbenos a{' '}
        <a href={`mailto:${EMPRESA.correo}`}>{EMPRESA.correo}</a>.
      </p>
    </Documento>
  )
}

export function Privacidad() {
  return (
    <Documento titulo="Política de privacidad">
      <p>
        En esta política explicamos qué datos trata Dictasalud, para qué y cuáles son tus derechos, conforme a la
        Ley N° 19.628 sobre protección de la vida privada y la Ley N° 21.719 que la modifica. El responsable es{' '}
        {EMPRESA.razonSocial}, RUT {EMPRESA.rut}.
      </p>

      <h2>1. Datos que tratamos</h2>
      <ul>
        <li>
          <strong>Datos de tu cuenta:</strong> nombre, apellidos, RUT, correo electrónico, profesión, especialidad,
          región, comuna y el plan que elegiste.
        </li>
        <li>
          <strong>Lugares de trabajo</strong> que guardas para el encabezado de tus informes.
        </li>
        <li>
          <strong>Uso del servicio:</strong> minutos transcritos, fecha de tu última actividad y registros técnicos
          de seguridad.
        </li>
        <li>
          <strong>Transcripciones de audios subidos:</strong> el texto resultante, hasta que lo borres.
        </li>
      </ul>

      <h2>2. Audio y datos de pacientes</h2>
      <ul>
        <li>
          <strong>Dictado:</strong> el texto se obtiene con el servicio de reconocimiento de voz de tu navegador
          (Google en Chrome, Microsoft en Edge), que recibe el audio para convertirlo en texto. Dictasalud no guarda
          ese audio ni la transcripción en sus servidores.
        </li>
        <li>
          <strong>Audios subidos:</strong> se transcriben con un proveedor de reconocimiento de voz (Amazon
          Transcribe o Groq). El archivo de audio se borra automáticamente dentro de 24 horas; el texto queda
          guardado en tu cuenta hasta que lo elimines.
        </li>
        <li>
          <strong>Ordenamiento del informe:</strong> cuando se usa, el texto se envía a un modelo de inteligencia
          artificial (Amazon Bedrock o Groq) para darle formato.
        </li>
        <li>
          <strong>Informes:</strong> se generan en tu navegador y Dictasalud no guarda una copia.
        </li>
      </ul>
      <p>
        Te recomendamos dictar solo la información clínica necesaria y evitar datos que identifiquen al paciente
        cuando no sean indispensables.
      </p>

      <h2>3. Para qué los usamos</h2>
      <p>
        Para crear y administrar tu cuenta, prestar el servicio, llevar la cuenta de tus minutos, enviarte avisos
        relacionados con el servicio (por ejemplo, cuando te quedan pocos minutos), mantener la seguridad y cumplir
        obligaciones legales. No vendemos tus datos ni los usamos para publicidad.
      </p>

      <h2>4. Con quién los compartimos</h2>
      <p>Usamos proveedores que tratan datos por encargo nuestro:</p>
      <ul>
        <li>
          <strong>Amazon Web Services</strong> (servidores, base de datos, almacenamiento, inicio de sesión, correos,
          transcripción e inteligencia artificial), en la región de Ohio, Estados Unidos.
        </li>
        <li>
          <strong>Groq</strong> (transcripción e inteligencia artificial), en Estados Unidos.
        </li>
        <li>
          <strong>Cloudflare</strong> (red y seguridad del sitio).
        </li>
        <li>
          <strong>Google</strong> y <strong>Microsoft</strong>, a través del reconocimiento de voz del navegador.
        </li>
        <li>
          <strong>FormSubmit</strong>, si nos escribes desde el formulario de contacto.
        </li>
      </ul>
      <p>
        Algunos de estos proveedores están fuera de Chile, por lo que tus datos pueden transferirse al extranjero
        con medidas de seguridad adecuadas.
      </p>

      <h2>5. Cuánto tiempo los guardamos</h2>
      <p>
        Mientras tu cuenta esté activa. Al eliminarla, borramos tus datos de nuestras bases de datos, salvo aquellos
        que debamos conservar por obligación legal.
      </p>

      <h2>6. Seguridad</h2>
      <p>
        Las conexiones van cifradas, la base de datos y el almacenamiento están cifrados, y el acceso está
        restringido. Ningún sistema es infalible: si detectamos un incidente que afecte tus datos, te lo
        informaremos.
      </p>

      <h2>7. Tus derechos</h2>
      <p>
        Puedes pedir acceso, rectificación, supresión, oposición y portabilidad de tus datos escribiendo a{' '}
        <a href={`mailto:${EMPRESA.correo}`}>{EMPRESA.correo}</a>. También puedes eliminar tu cuenta directamente
        desde <em>Mi perfil</em>.
      </p>

      <h2>8. Almacenamiento en tu navegador</h2>
      <p>
        Usamos el almacenamiento del navegador para mantener tu sesión y guardar preferencias, como el logo de tu
        lugar de trabajo. No usamos cookies de publicidad.
      </p>

      <h2>9. Cambios</h2>
      <p>Si actualizamos esta política, publicaremos la nueva versión aquí con su fecha.</p>
    </Documento>
  )
}
