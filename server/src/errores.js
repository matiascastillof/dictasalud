import { ZodError } from 'zod';

/** Error con un código HTTP y un mensaje listo para mostrar al usuario. */
export class ErrorHttp extends Error {
  constructor(status, mensaje, codigo) {
    super(mensaje);
    this.status = status;
    this.codigo = codigo;
  }
}

/** Último middleware: convierte cualquier error en una respuesta JSON { mensaje, codigo }. */
export function manejarErrores(err, req, res, _next) {
  if (err instanceof ErrorHttp) {
    return res.status(err.status).json({ mensaje: err.message, codigo: err.codigo });
  }
  if (err instanceof ZodError) {
    const primero = err.issues[0];
    return res.status(400).json({ mensaje: primero?.message ?? 'Datos no válidos.', codigo: 'datos_invalidos' });
  }
  // Errores de express.json() / express.raw()
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ mensaje: 'El archivo es demasiado grande.', codigo: 'muy_grande' });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ mensaje: 'Datos no válidos.', codigo: 'datos_invalidos' });
  }
  console.error(`Error en ${req.method} ${req.originalUrl}:`, err);
  return res.status(500).json({ mensaje: 'Ocurrió un error en el servidor. Inténtalo nuevamente.', codigo: 'error_servidor' });
}
