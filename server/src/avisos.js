// Correos de aviso que envía la API (desde no-reply@dictasalud.com, con Amazon SES).

const NOMBRES_PLAN = {
  'horas-5': 'plan de 5 horas',
  'horas-15': 'plan de 15 horas',
  mensual: 'plan de 30 horas al mes',
};

const escapar = (t) =>
  String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Correo que avisa que quedan pocos minutos. Devuelve { asunto, html, texto }. */
export function correoMinutosBajos({ nombre, resumen }) {
  const minutos = Math.floor(resumen.segundosRestantes / 60);
  const plan = NOMBRES_PLAN[resumen.plan] ?? 'plan';
  const cuando =
    resumen.periodo === 'mes'
      ? 'Tus minutos se renuevan el primer día de cada mes.'
      : 'Cuando se acaben, podrás comprar un nuevo paquete para seguir transcribiendo.';
  const saludo = nombre ? `Hola, ${nombre}:` : 'Hola:';
  const asunto = `Te quedan ${minutos} minutos de transcripción en Dictasalud`;

  const texto = [
    saludo,
    '',
    `Te quedan ${minutos} minutos de transcripción en tu ${plan}.`,
    cuando,
    '',
    'Revisa tu saldo en https://dictasalud.com/app',
    '',
    'Este es un correo automático, por favor no respondas.',
  ].join('\n');

  const html = `<div style="margin:0;padding:32px 16px;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
    <tr><td style="background:#0f1b2d;padding:22px 32px;">
      <span style="font-size:22px;font-weight:bold;color:#ffffff;">Dicta<span style="color:#4a9be8;">salud</span></span>
    </td></tr>
    <tr><td style="padding:32px;color:#1e293b;">
      <p style="margin:0 0 12px;font-size:15px;">${escapar(saludo)}</p>
      <h1 style="margin:0 0 16px;font-size:20px;color:#0f1b2d;">Te quedan ${minutos} minutos de transcripci&oacute;n</h1>
      <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#475569;">Te avisamos con tiempo para que no te quedes sin minutos en medio de tu jornada. Este aviso corresponde a tu ${escapar(plan)}.</p>
      <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#475569;">${escapar(cuando)}</p>
      <div style="text-align:center;">
        <a href="https://dictasalud.com/app" style="display:inline-block;padding:12px 24px;background:#4a9be8;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:bold;">Ver mis minutos</a>
      </div>
    </td></tr>
    <tr><td style="padding:18px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#94a3b8;text-align:center;">
      Correo autom&aacute;tico, por favor no respondas.<br>&copy; Dictasalud &middot; <a href="https://dictasalud.com" style="color:#4a9be8;text-decoration:none;">dictasalud.com</a>
    </td></tr>
  </table>
</div>`;

  return { asunto, html, texto };
}

/** Marco HTML común de los correos (mismo diseño que el código de verificación). */
function plantilla(cuerpo) {
  // lang="es" para que Gmail y Outlook no lo tomen por inglés ni ofrezcan traducirlo.
  return `<!DOCTYPE html>
<html lang="es" xml:lang="es">
<head><meta charset="UTF-8"><meta http-equiv="Content-Language" content="es"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body lang="es" style="margin:0;padding:0;">
<div lang="es" style="margin:0;padding:32px 16px;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
    <tr><td style="background:#0f1b2d;padding:22px 32px;">
      <span style="font-size:22px;font-weight:bold;color:#ffffff;">Dicta<span style="color:#4a9be8;">salud</span></span>
    </td></tr>
    <tr><td style="padding:32px;color:#1e293b;font-size:15px;line-height:1.6;">${cuerpo}</td></tr>
    <tr><td style="padding:18px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#94a3b8;text-align:center;">
      Correo autom&aacute;tico, por favor no respondas.<br>&copy; Dictasalud &middot; <a href="https://dictasalud.com" style="color:#4a9be8;text-decoration:none;">dictasalud.com</a>
    </td></tr>
  </table>
</div>
</body>
</html>`;
}

/** Bienvenida al completar el registro. */
export function correoBienvenida({ nombre }) {
  const saludo = nombre ? `¡Bienvenido/a a Dictasalud, ${nombre}!` : '¡Bienvenido/a a Dictasalud!';
  const asunto = 'Bienvenido/a a Dictasalud';
  const texto = [
    saludo,
    '',
    'Tu cuenta ya está lista. Así empiezas:',
    '1. Elige tu lugar de trabajo para el encabezado de tus informes.',
    '2. Dicta tu nota y presiona «Realizar transcripción».',
    '3. Revisa el texto, agrega escalas clínicas y descarga el informe.',
    '',
    'Recuerda: la transcripción puede tener errores. Revisa siempre el informe antes de entregarlo.',
    '',
    'Entra en https://dictasalud.com/app',
  ].join('\n');
  const html = plantilla(`
      <h1 style="margin:0 0 16px;font-size:20px;color:#0f1b2d;">${escapar(saludo)}</h1>
      <p style="margin:0 0 12px;color:#475569;">Tu cuenta ya est&aacute; lista. As&iacute; empiezas:</p>
      <ol style="margin:0 0 16px;padding-left:20px;color:#475569;">
        <li>Elige tu <strong>lugar de trabajo</strong> para el encabezado de tus informes.</li>
        <li>Dicta tu nota y presiona <strong>&laquo;Realizar transcripci&oacute;n&raquo;</strong>.</li>
        <li>Revisa el texto, agrega escalas cl&iacute;nicas y descarga el informe.</li>
      </ol>
      <p style="margin:0 0 24px;padding:12px 14px;background:#fff7e0;border-radius:8px;color:#5c4500;font-size:14px;">La transcripci&oacute;n puede tener errores. Revisa siempre el informe antes de entregarlo.</p>
      <div style="text-align:center;"><a href="https://dictasalud.com/app" style="display:inline-block;padding:12px 24px;background:#4a9be8;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:bold;">Entrar a Dictasalud</a></div>`);
  return { asunto, html, texto };
}

const NOMBRES_PROFESION = {
  medico: 'Médico/a cirujano/a',
  odontologo: 'Odontólogo/a',
  enfermero: 'Enfermero/a',
  matrona: 'Matrón/a',
  kinesiologo: 'Kinesiólogo/a',
  nutricionista: 'Nutricionista',
  psicologo: 'Psicólogo/a',
  fonoaudiologo: 'Fonoaudiólogo/a',
  tecnologo: 'Tecnólogo/a médico/a',
  terapeuta: 'Terapeuta ocupacional',
  quimico: 'Químico/a farmacéutico/a',
  tens: 'TENS',
  podologo: 'Podólogo/a',
};

/** 123456785 → 12.345.678-5 */
const formatearRut = (rut) => {
  const limpio = String(rut ?? '');
  if (limpio.length < 2) return limpio;
  return `${limpio.slice(0, -1).replace(/\B(?=(\d{3})+(?!\d))/g, '.')}-${limpio.slice(-1)}`;
};

/** Aviso interno (a contacto@) de que un profesional eliminó su cuenta. */
export function correoCuentaEliminada({ ficha, motivo, detalle, fecha }) {
  const filas = [
    ['Correo', ficha.correo],
    ['Nombre', `${ficha.nombre} ${ficha.apellidos}`],
    ['RUT', formatearRut(ficha.rut)],
    ['Profesión', NOMBRES_PROFESION[ficha.profesion] ?? ficha.profesion],
    ['Plan', NOMBRES_PLAN[ficha.plan] ?? 'Sin plan'],
    ['Registrado el', new Date(ficha.creado_en).toLocaleDateString('es-CL', { timeZone: 'America/Santiago' })],
    ['Eliminada el', fecha.toLocaleString('es-CL', { timeZone: 'America/Santiago' })],
    ['Motivo', motivo],
    ['Comentario', detalle || '—'],
  ];
  const asunto = `Cuenta eliminada: ${ficha.correo}`;
  const texto = [`El usuario ${ficha.correo} eliminó su cuenta de Dictasalud.`, '', ...filas.map(([k, v]) => `${k}: ${v}`)].join('\n');
  const html = plantilla(`
      <h1 style="margin:0 0 16px;font-size:18px;color:#0f1b2d;">El usuario ${escapar(ficha.correo)} elimin&oacute; su cuenta</h1>
      <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;font-size:14px;">
        ${filas
          .map(
            ([k, v]) =>
              `<tr><td style="padding:8px 0;border-bottom:1px solid #e2e8f0;color:#64748b;width:130px;">${escapar(k)}</td><td style="padding:8px 0;border-bottom:1px solid #e2e8f0;color:#0f1b2d;">${escapar(v)}</td></tr>`,
          )
          .join('')}
      </table>
      <p style="margin:16px 0 0;color:#64748b;font-size:13px;">Sus datos ya fueron borrados de la base de datos y su cuenta de acceso fue eliminada.</p>`);
  return { asunto, html, texto };
}
