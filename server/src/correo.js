// Envío de correos con Amazon SES (API v2). Las credenciales vienen del rol de IAM del EC2.

/** Crea la función enviarCorreo({ para, asunto, html, texto }). */
export function crearEnviadorCorreo({ region, remitente }) {
  let cliente;
  return async function enviarCorreo({ para, asunto, html, texto }) {
    const { SESv2Client, SendEmailCommand } = await import('@aws-sdk/client-sesv2');
    cliente ??= new SESv2Client({ region });
    await cliente.send(
      new SendEmailCommand({
        FromEmailAddress: remitente,
        Destination: { ToAddresses: [para] },
        Content: {
          Simple: {
            Subject: { Data: asunto, Charset: 'UTF-8' },
            Body: { Html: { Data: html, Charset: 'UTF-8' }, Text: { Data: texto, Charset: 'UTF-8' } },
          },
        },
      }),
    );
  };
}
