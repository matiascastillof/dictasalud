import express, { Router } from 'express';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from '@aws-sdk/client-s3';
import { ErrorHttp } from '../errores.js';

const TIPOS = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_BYTES = 2 * 1024 * 1024;

/** Revisa los primeros bytes del archivo para confirmar que de verdad es una imagen. */
function esImagen(buf, tipo) {
  if (tipo === 'image/png') return buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  if (tipo === 'image/jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (tipo === 'image/webp') return buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
  return false;
}

/** Firma del profesional con sesión, guardada en un bucket privado de S3: firmas/<id>/firma */
export function rutasFirma({ s3, bucket }) {
  const r = Router();
  const clave = (req) => `firmas/${req.usuario.id}/firma`;

  r.get('/firma', async (req, res) => {
    let objeto;
    try {
      objeto = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: clave(req) }));
    } catch (err) {
      // Sin s3:ListBucket (mínimo privilegio), S3 responde 403 en vez de 404 si el objeto no existe.
      const codigo = err?.$metadata?.httpStatusCode;
      if (err?.name === 'NoSuchKey' || err?.name === 'NotFound' || codigo === 404 || codigo === 403) {
        throw new ErrorHttp(404, 'Todavía no guardas una firma.', 'sin_firma');
      }
      throw err;
    }
    res.set('Content-Type', objeto.ContentType ?? 'image/png');
    res.set('Cache-Control', 'no-store');
    res.send(Buffer.from(await objeto.Body.transformToByteArray()));
  });

  r.put('/firma', express.raw({ type: TIPOS, limit: MAX_BYTES }), async (req, res) => {
    const tipo = (req.headers['content-type'] ?? '').split(';')[0].trim();
    if (!Buffer.isBuffer(req.body) || !req.body.length || !TIPOS.includes(tipo) || !esImagen(req.body, tipo)) {
      throw new ErrorHttp(415, 'La firma debe ser una imagen PNG, JPG o WEBP.', 'formato_invalido');
    }
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: clave(req), Body: req.body, ContentType: tipo }));
    res.status(204).end();
  });

  r.delete('/firma', async (req, res) => {
    await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: clave(req) }));
    res.status(204).end();
  });

  return r;
}
