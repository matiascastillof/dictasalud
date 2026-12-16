/**
 * Funciones que dependen del envío de correos (Amazon Cognito + Amazon SES).
 */

/** Pide confirmar la cuenta con un código enviado al correo. Debe coincidir con la verificación de Cognito. */
export const CONFIRMAR_CORREO = true

/** Muestra "¿Olvidaste tu contraseña?" y las páginas para restablecerla con un código. */
export const RECUPERAR_CONTRASENA = true

/**
 * Cuenta que entra al panel de administración (/admin). La API también lo comprueba:
 * cambiar este valor solo cambia a dónde se lleva al usuario al iniciar sesión.
 */
export const ADMIN_CORREO = 'admin@dictasalud.com'
