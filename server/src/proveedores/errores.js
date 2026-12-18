/**
 * Error de un proveedor externo (Groq, Bedrock, ...).
 * - reintentable: 429, 5xx, tiempo agotado o red caída. El worker vuelve a intentarlo más tarde.
 * - esperaSeg: lo que pidió el proveedor con "retry-after", si lo dijo.
 * - codigo: texto corto para logs y motivo_fallo (nunca datos clínicos).
 */
export class ErrorProveedor extends Error {
  name = 'ErrorProveedor';
  constructor(codigo, { reintentable = false, esperaSeg = null, estado = null } = {}) {
    super(codigo);
    this.codigo = codigo;
    this.reintentable = reintentable;
    this.esperaSeg = esperaSeg;
    this.estado = estado;
  }
}

/** Traduce una respuesta HTTP fallida en ErrorProveedor, sin leer ni registrar su cuerpo. */
export function errorDesdeRespuesta(res, proveedor) {
  const espera = Number(res.headers.get('retry-after'));
  const reintentable = res.status === 429 || res.status >= 500;
  return new ErrorProveedor(`${proveedor}_http_${res.status}`, {
    reintentable,
    estado: res.status,
    esperaSeg: Number.isFinite(espera) && espera > 0 ? Math.min(espera, 3600) : null,
  });
}

/** Un fetch que no llegó a responder (red o tiempo agotado) se puede reintentar. */
export function errorDeRed(err, proveedor) {
  if (err instanceof ErrorProveedor) return err;
  const tiempo = err?.name === 'TimeoutError' || err?.name === 'AbortError';
  return new ErrorProveedor(`${proveedor}_${tiempo ? 'tiempo_agotado' : 'red'}`, { reintentable: true });
}
