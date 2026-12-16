import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { ErrorHttp } from './errores.js';

/**
 * Crea la función que valida el token de identidad de Cognito que envía el navegador.
 * Comprueba la firma, que no esté vencido y que sea de nuestro grupo de usuarios y cliente.
 */
export function crearVerificador({ userPoolId, clientId }) {
  const verificador = CognitoJwtVerifier.create({ userPoolId, clientId, tokenUse: 'id' });
  return (token) => verificador.verify(token);
}

/**
 * Middleware que exige sesión. Deja en req.usuario el id (sub de Cognito, que es el
 * id del profesional en la base) y el correo.
 */
export function exigirSesion(verificarToken) {
  return async (req, _res, next) => {
    const [tipo, token] = (req.headers.authorization ?? '').split(' ');
    if (tipo !== 'Bearer' || !token) {
      return next(new ErrorHttp(401, 'Tu sesión expiró. Vuelve a iniciar sesión.', 'sin_sesion'));
    }
    let datos;
    try {
      datos = await verificarToken(token);
    } catch {
      return next(new ErrorHttp(401, 'Tu sesión expiró. Vuelve a iniciar sesión.', 'sin_sesion'));
    }
    const email = typeof datos.email === 'string' ? datos.email.trim().toLowerCase() : '';
    if (!datos.sub || !email) {
      return next(new ErrorHttp(403, 'Tu cuenta no tiene un correo asociado.', 'sin_correo'));
    }
    req.usuario = { id: datos.sub, email, verificado: datos.email_verified === true };
    next();
  };
}
