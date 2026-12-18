/**
 * Funciones que dependen del envío de correos (Amazon Cognito + Amazon SES).
 */

/** Pide confirmar la cuenta con un código enviado al correo. Debe coincidir con la verificación de Cognito. */
export const CONFIRMAR_CORREO = true

/** Muestra "¿Olvidaste tu contraseña?" y las páginas para restablecerla con un código. */
export const RECUPERAR_CONTRASENA = true

/**
 * Firma digital en el perfil y en los informes. Desactivada por ahora (diciembre 2026):
 * se retomará más adelante. Al volver a activarla, revisar también el error 500 de /api/firma
 * (falta s3:ListBucket en el rol del EC2).
 */
export const FIRMAS_HABILITADAS = false

/**
 * Cuenta que entra al panel de administración (/admin). La API también lo comprueba:
 * cambiar este valor solo cambia a dónde se lleva al usuario al iniciar sesión.
 */
export const ADMIN_CORREO = 'admin@dictasalud.com'
