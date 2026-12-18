import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { exigirSesion } from './auth.js';
import { manejarErrores, ErrorHttp } from './errores.js';
import { query } from './db.js';
import { rutasPerfil, rutasPublicasPerfil } from './rutas/perfil.js';
import { rutasFirma } from './rutas/firma.js';
import { rutasLugares } from './rutas/lugares.js';
import { rutasUso } from './rutas/uso.js';
import { registrarActividad, rutasAdmin } from './rutas/admin.js';
import { rutasTranscripciones } from './rutas/transcripciones.js';
import { rutasInformes } from './rutas/informes.js';

const demasiados = { mensaje: 'Demasiadas solicitudes. Espera unos minutos e inténtalo de nuevo.', codigo: 'demasiados' };

/**
 * Arma la API. Recibe sus dependencias para poder probarla sin AWS:
 * - verificarToken: valida el token de Cognito y devuelve su contenido.
 * - s3 y bucketDocumentos: dónde se guardan las firmas.
 * - proxies: cuántos proxies hay delante (Cloudflare + Nginx), para conocer la IP real.
 * - transcripcion: { s3, transcribe, bucket, firmar?, opciones? } para las transcripciones (opcional).
 * - informeIa: { proveedor, cuotaDiaria?, consumo? } para «Ordenar con IA» (opcional).
 */
export function crearApp({ verificarToken, s3, bucketDocumentos, proxies = 2, transcripcion, enviarCorreo, admin, informeIa }) {
  const app = express();
  app.set('trust proxy', proxies);
  app.use(helmet());

  const api = express.Router();
  api.use(express.json({ limit: '1mb' }));

  api.get('/salud', async (_req, res) => {
    await query('select 1');
    res.json({ ok: true });
  });

  // Rutas públicas, con un límite por IP para evitar abusos.
  api.use(
    '/rut-disponible',
    rateLimit({ windowMs: 60_000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false, message: demasiados }),
  );
  api.use(rutasPublicasPerfil());

  // Desde aquí, todo exige sesión de Cognito y tiene un límite por usuario.
  api.use(exigirSesion(verificarToken));
  api.use(
    rateLimit({
      windowMs: 5 * 60_000,
      limit: 300,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      keyGenerator: (req) => req.usuario.id,
      message: demasiados,
    }),
  );
  // Usuarios conectados: cada llamada con sesión actualiza la última actividad.
  api.use(registrarActividad());
  api.post('/actividad', (_req, res) => res.status(204).end());
  if (admin) api.use(rutasAdmin(admin));
  api.use(rutasPerfil({ enviarCorreo, correoContacto: admin?.correoContacto, s3, bucketDocumentos }));
  api.use(rutasFirma({ s3, bucket: bucketDocumentos }));
  api.use(rutasLugares());
  api.use(rutasUso({ enviarCorreo }));
  if (transcripcion) api.use(rutasTranscripciones(transcripcion));
  if (informeIa) api.use(rutasInformes(informeIa));

  api.use((_req, _res, next) => next(new ErrorHttp(404, 'Ruta no encontrada.', 'no_encontrada')));

  app.use('/api', api);
  app.use(manejarErrores);
  return app;
}
