import fs from 'node:fs';
import pg from 'pg';
import { Signer } from '@aws-sdk/rds-signer';
import { S3Client } from '@aws-sdk/client-s3';
import { procesarMensaje } from './procesar.mjs';

/*
 * Lambda (Node.js 22, dentro de la VPC sin NAT): recibe de SQS los eventos de fin de trabajo
 * de Transcribe, lee el resultado de S3 (endpoint gateway) y lo guarda en RDS como
 * dictasalud_lambda con autenticación IAM (el token se firma localmente, sin red).
 * Variables: DB_HOST, DB_NAME, DB_USER, BUCKET. Trigger SQS con "ReportBatchItemFailures".
 */
const region = process.env.AWS_REGION ?? 'us-east-2';
const s3 = new S3Client({ region });
const ca = fs.readFileSync(new URL('./global-bundle.pem', import.meta.url), 'utf8');
const VIDA_MAX_MS = 10 * 60_000;

let cliente = null;
let abiertoEn = 0;

async function conectar() {
  if (cliente && Date.now() - abiertoEn < VIDA_MAX_MS) return cliente;
  await cerrar();
  const host = process.env.DB_HOST;
  const user = process.env.DB_USER ?? 'dictasalud_lambda';
  const password = await new Signer({ hostname: host, port: 5432, username: user, region }).getAuthToken();
  cliente = new pg.Client({
    host,
    port: 5432,
    database: process.env.DB_NAME ?? 'dictasalud',
    user,
    password,
    ssl: { ca, rejectUnauthorized: true },
    statement_timeout: 5000,
    connectionTimeoutMillis: 5000,
  });
  cliente.on('error', () => {
    cliente = null;
  });
  await cliente.connect();
  abiertoEn = Date.now();
  return cliente;
}

async function cerrar() {
  const c = cliente;
  cliente = null;
  await c?.end().catch(() => {});
}

export async function handler(event) {
  const batchItemFailures = [];
  for (const registro of event.Records ?? []) {
    try {
      await procesarMensaje(registro.body, { db: await conectar(), s3, bucket: process.env.BUCKET });
    } catch (err) {
      console.log(JSON.stringify({ evento: 'error_mensaje', tipo: err?.name ?? 'Error' }));
      batchItemFailures.push({ itemIdentifier: registro.messageId });
      if (err?.code || err?.name === 'Error') await cerrar(); // error de la base (pg): reconectar en el próximo
    }
  }
  return { batchItemFailures };
}
