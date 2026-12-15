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
