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

/**
 * Ejecuta varias consultas en una transacción: o se guardan todas o ninguna.
 * No llamar a servicios externos (S3, Transcribe…) dentro de fn: la base corta una
 * transacción inactiva a los 30 s (idle_in_transaction_session_timeout).
 */
export async function transaccion(fn) {
  const cliente = await pool.connect();
  // Mientras la conexión está prestada, pg-pool no escucha sus errores. Sin este manejador,
  // un corte de la base (por ejemplo, 25P03 por transacción inactiva) termina el proceso entero.
  let errorConexion = null;
  const alPerderConexion = (err) => {
    errorConexion = err ?? new Error('conexion_perdida');
    console.error('Se perdió la conexión con la base durante una transacción:', err?.code ?? err?.message);
  };
  cliente.on('error', alPerderConexion);
  try {
    await cliente.query('begin');
    const resultado = await fn(cliente);
    await cliente.query('commit');
    return resultado;
  } catch (err) {
    if (!errorConexion) await cliente.query('rollback').catch(() => {});
    throw err;
  } finally {
    cliente.removeListener('error', alPerderConexion);
    // Con error, la conexión se descarta en vez de volver al pool.
    cliente.release(errorConexion ?? undefined);
  }
}

export async function cerrarDb() {
  await pool?.end();
}
