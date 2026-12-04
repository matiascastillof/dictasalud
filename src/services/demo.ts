/** Correo que recibe las solicitudes de demo. */
const CORREO_VENTAS = 'ventas@dictasalud.com'

/**
 * Envía la solicitud de demo a ventas mediante FormSubmit (https://formsubmit.co).
 * La primera vez que se use, FormSubmit manda un correo de activación a
 * CORREO_VENTAS: hay que confirmarlo para que empiecen a llegar las solicitudes.
 */
export async function solicitarDemo(correo: string): Promise<void> {
  const respuesta = await fetch(`https://formsubmit.co/ajax/${CORREO_VENTAS}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      _subject: 'Nueva solicitud de demo - Dictasalud',
      _template: 'table',
      _replyto: correo,
      correo,
      origen: 'Página de inicio - Solicitar demo',
    }),
  })

  const datos = (await respuesta.json().catch(() => null)) as { success?: string | boolean } | null
  if (!respuesta.ok || String(datos?.success) !== 'true') {
    throw new Error('No se pudo enviar la solicitud')
  }
}
