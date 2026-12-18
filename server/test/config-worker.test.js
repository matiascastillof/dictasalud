import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

// Cada caso en un proceso nuevo: config.js se evalúa una sola vez al importarse.
function usuarioBd(env) {
  const salida = execFileSync(
    process.execPath,
    ['--input-type=module', '-e', "const { config } = await import('./src/config.js'); console.log(JSON.stringify([config.proceso, config.db.user, config.db.secretId]))"],
    {
      cwd: new URL('..', import.meta.url),
      env: {
        PATH: process.env.PATH,
        COGNITO_USER_POOL_ID: 'p',
        COGNITO_CLIENT_ID: 'c',
        DB_HOST: 'localhost',
        DB_USER: 'dictasalud_app',
        DB_SECRET_ID: 'dictasalud/db-app',
        S3_BUCKET_DOCUMENTOS: 'd',
        S3_BUCKET_AUDIOS: 'a',
        ...env,
      },
    },
  );
  return JSON.parse(salida);
}

test('la API se conecta con su usuario', () => {
  assert.deepEqual(usuarioBd({}), ['api', 'dictasalud_app', 'dictasalud/db-app']);
});

test('el transcriptor se conecta como dictasalud_worker aunque el .env traiga DB_USER de la API', () => {
  assert.deepEqual(usuarioBd({ DICTASALUD_PROCESO: 'transcriptor', WORKER_DB_USER: 'dictasalud_worker', WORKER_DB_SECRET_ID: 'dictasalud/db-worker' }), [
    'transcriptor',
    'dictasalud_worker',
    'dictasalud/db-worker',
  ]);
});

test('el worker no arranca sin DICTASALUD_PROCESO (evita conectarse como la API)', () => {
  let codigo = 0;
  let salida = '';
  try {
    execFileSync(process.execPath, ['src/tareas/transcriptor.js'], {
      cwd: new URL('..', import.meta.url),
      env: { PATH: process.env.PATH, COGNITO_USER_POOL_ID: 'p', COGNITO_CLIENT_ID: 'c', DB_HOST: 'localhost', DB_SECRET_ID: 'x', S3_BUCKET_DOCUMENTOS: 'd', S3_BUCKET_AUDIOS: 'a' },
      stdio: 'pipe',
    });
  } catch (err) {
    codigo = err.status;
    salida = String(err.stdout);
  }
  assert.equal(codigo, 1);
  assert.match(salida, /worker_mal_configurado/);
});
