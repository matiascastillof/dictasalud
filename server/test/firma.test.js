import './entorno.js';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { crearApp } from '../src/app.js';
import { verificarFalso } from './apoyo.js';

/** S3 que responde a GetObject con el error indicado (como el SDK real). */
const s3QueFalla = (error) => ({ send: async () => { throw error; } });

async function levantar(s3) {
  const app = crearApp({ verificarToken: verificarFalso, s3, bucketDocumentos: 'docs', proxies: 0 });
  const servidor = await new Promise((ok) => { const s = app.listen(0, '127.0.0.1', () => ok(s)); });
  return { servidor, url: `http://127.0.0.1:${servidor.address().port}/api/firma` };
}
const cab = { Authorization: 'Bearer tok:11111111-1111-4111-8111-111111111111:ana@prueba.cl' };
const servidores = [];
after(() => servidores.forEach((s) => s.close()));

test('sin firma guardada responde 404 aunque S3 diga 403 (sin permiso para listar)', async () => {
  // Lo que pasa en producción: el rol del EC2 no tiene s3:ListBucket.
  const negado = Object.assign(new Error('AccessDenied'), { name: 'AccessDenied', $metadata: { httpStatusCode: 403 } });
  const { servidor, url } = await levantar(s3QueFalla(negado));
  servidores.push(servidor);
  const r = await fetch(url, { headers: cab });
  assert.equal(r.status, 404);
  assert.equal((await r.json()).codigo, 'sin_firma');
});

test('sin firma guardada responde 404 con NoSuchKey', async () => {
  const noExiste = Object.assign(new Error('NoSuchKey'), { name: 'NoSuchKey', $metadata: { httpStatusCode: 404 } });
  const { servidor, url } = await levantar(s3QueFalla(noExiste));
  servidores.push(servidor);
  assert.equal((await fetch(url, { headers: cab })).status, 404);
});

test('otros errores de S3 siguen siendo error del servidor', async () => {
  const caido = Object.assign(new Error('InternalError'), { name: 'InternalError', $metadata: { httpStatusCode: 500 } });
  const { servidor, url } = await levantar(s3QueFalla(caido));
  servidores.push(servidor);
  const r = await fetch(url, { headers: cab });
  assert.ok(r.status >= 500);
});
