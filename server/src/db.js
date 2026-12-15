import fs from 'node:fs';
import pg from 'pg';
import { SecretsManagerClient, GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';
import { config } from './config.js';

// Las fechas sin hora se devuelven como texto "AAAA-MM-DD", sin convertir a la zona horaria del servidor.
pg.types.setTypeParser(pg.types.builtins.DATE, (v) => v);

/** Lee la contraseña de la base desde Secrets Manager, con el rol de IAM del servidor. */
async function leerPassword() {
  const sm = new SecretsManagerClient({ region: config.region });
  const res = await sm.send(new GetSecretValueCommand({ SecretId: config.db.secretId }));
  const secreto = JSON.parse(res.SecretString ?? '{}');
  if (!secreto.password) throw new Error('El secreto de la base no tiene la clave "password"');
  return secreto.password;
}

let pool;

export async function iniciarDb() {
  pool = new pg.Pool({
    host: config.db.host,
    port: config.db.port,
    database: config.db.database,
    user: config.db.user,
    password: await leerPassword(),
    max: 10,
    idleTimeoutMillis: 30_000,
    // Corta transacciones abiertas sin actividad (por ejemplo, si AWS tarda en responder).
    idle_in_transaction_session_timeout: 30_000,
    // No esperar indefinidamente por una conexión libre.
    connectionTimeoutMillis: 5_000,
    // Conexión cifrada y verificada con el certificado oficial de RDS.
    ssl: { ca: fs.readFileSync(config.db.caPath, 'utf8'), rejectUnauthorized: true },
  });
  pool.on('error', (err) => console.error('Error en una conexión inactiva de la base:', err));
  // Falla al arrancar si la base no responde, en vez de fallar con el primer usuario.
  await pool.query('select 1');
}

/** Usa un pool ya creado (para pruebas locales). */
export function usarPool(otro) {
  pool = otro;
}

export function query(texto, params) {
  return pool.query(texto, params);
}

/** Ejecuta varias consultas en una transacción: o se guardan todas o ninguna. */
export async function transaccion(fn) {
  const cliente = await pool.connect();
  try {
    await cliente.query('begin');
    const resultado = await fn(cliente);
    await cliente.query('commit');
    return resultado;
  } catch (err) {
    await cliente.query('rollback').catch(() => {});
    throw err;
  } finally {
    cliente.release();
  }
}

export async function cerrarDb() {
  await pool?.end();
}
