// Apoyo para las pruebas que usan PostgreSQL. Se activan con TEST_DATABASE_URL apuntando a una
// base vacía de pruebas, por ejemplo: postgres://postgres@localhost:5432/dictasalud_test
// Deben existir los roles dictasalud_app, dictasalud_lambda y dictasalud_worker.
import './entorno.js';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { crearApp } from '../src/app.js';
import { usarPool } from '../src/db.js';

export const URL_BD = process.env.TEST_DATABASE_URL;
export const BUCKET = 'audios-prueba';

export async function prepararBd() {
  const admin = new pg.Client({ connectionString: URL_BD });
  await admin.connect();
  await admin.query('drop schema public cascade; create schema public; grant usage on schema public to public');
  await admin.query('drop type if exists estado_transcripcion cascade').catch(() => {});
  for (const archivo of ['001_esquema.sql', '002_transcripciones.sql', '007_proveedores.sql', '008_informe_ia.sql', '011_informe_audio.sql']) {
    await admin.query(fs.readFileSync(new URL(`../sql/${archivo}`, import.meta.url), 'utf8'));
  }
  return admin;
}

/** Pool que se conecta como dictasalud_app (mismos permisos que en producción). */
export function poolApp() {
  const url = new URL(URL_BD);
  url.username = 'dictasalud_app';
  url.password = '';
  return new pg.Pool({ connectionString: url.toString(), max: 10 });
}

/** Pool que se conecta como dictasalud_worker (el worker de Groq). */
export function poolWorker() {
  const url = new URL(URL_BD);
  url.username = 'dictasalud_worker';
  url.password = '';
  return new pg.Pool({ connectionString: url.toString(), max: 4 });
}

export function clienteLambda() {
  const url = new URL(URL_BD);
  url.username = 'dictasalud_lambda';
  url.password = '';
  return new pg.Client({ connectionString: url.toString() });
}

/** S3 en memoria: guarda objetos y responde Head/Get/DeleteObjects. */
export class S3Falso {
  constructor() {
    this.objetos = new Map();
    this.fallar = null;
  }
  poner(Key, cuerpo, ContentType) {
    this.objetos.set(Key, { cuerpo: Buffer.from(cuerpo), ContentType });
  }
  async send(cmd) {
    if (this.fallar) throw this.fallar;
    const { Key } = cmd.input;
    const nombre = cmd.constructor.name;
    if (nombre === 'HeadObjectCommand' || nombre === 'GetObjectCommand') {
      const o = this.objetos.get(Key);
      if (!o) throw Object.assign(new Error('no existe'), { name: nombre === 'HeadObjectCommand' ? 'NotFound' : 'NoSuchKey', $metadata: { httpStatusCode: 404 } });
      if (nombre === 'HeadObjectCommand') return { ContentLength: o.cuerpo.length, ContentType: o.ContentType };
      const [, desde, hasta] = /bytes=(\d+)-(\d+)/.exec(cmd.input.Range ?? '') ?? [];
      const parte = desde ? o.cuerpo.subarray(Number(desde), Number(hasta) + 1) : o.cuerpo;
      return { ContentLength: parte.length, Body: { transformToByteArray: async () => new Uint8Array(parte) } };
    }
    if (nombre === 'DeleteObjectsCommand') {
      for (const { Key: k } of cmd.input.Delete.Objects) this.objetos.delete(k);
      return {};
    }
    throw new Error(`Comando no simulado: ${nombre}`);
  }
}

export class TranscribeFalso {
  constructor() {
    this.trabajos = [];
    this.fallar = null;
    this.estados = new Map();
    this.antes = null; // función async opcional: simula una llamada lenta (p. ej. frenada por AWS)
  }
  async send(cmd) {
    if (this.antes) await this.antes(cmd);
    if (this.fallar) throw this.fallar;
    if (cmd.constructor.name === 'StartTranscriptionJobCommand') {
      this.trabajos.push(cmd.input);
      return {};
    }
    if (cmd.constructor.name === 'DeleteTranscriptionJobCommand') {
      this.borrados = [...(this.borrados ?? []), cmd.input.TranscriptionJobName];
      return {};
    }
    if (cmd.constructor.name === 'GetTranscriptionJobCommand') {
      return { TranscriptionJob: { TranscriptionJobStatus: this.estados.get(cmd.input.TranscriptionJobName) ?? 'FAILED' } };
    }
    throw new Error('no simulado');
  }
}

/** Token falso: "tok:<sub>:<email>". */
export async function verificarFalso(token) {
  const [prefijo, sub, email] = token.split(':');
  if (prefijo !== 'tok') throw new Error('token inválido');
  return { sub, email };
}

// Firma real (local, sin red) con credenciales de prueba.
const s3Firmas = new S3Client({ region: 'us-east-2', credentials: { accessKeyId: 'AKIDPRUEBA', secretAccessKey: 'secreto' } });

export async function levantar(pool, opciones = {}, crearProvs) {
  usarPool(pool);
  const s3 = new S3Falso();
  const transcribe = new TranscribeFalso();
  const proveedores = crearProvs?.({ s3, transcribe });
  const app = crearApp({
    verificarToken: verificarFalso,
    s3: new S3Falso(),
    bucketDocumentos: 'docs',
    proxies: 0,
    transcripcion: {
      s3,
      transcribe,
      bucket: BUCKET,
      proveedores,
      firmar: (cliente, params) => createPresignedPost(s3Firmas, params),
      opciones,
    },
  });
  const servidor = await new Promise((ok) => {
    const s = app.listen(0, '127.0.0.1', () => ok(s));
  });
  const base = `http://127.0.0.1:${servidor.address().port}/api`;
  return { s3, transcribe, servidor, base };
}

/** Crea un profesional con ficha y devuelve su id y cabeceras. */
export async function profesional(admin) {
  const id = randomUUID();
  const rut = String(Math.floor(10_000_000 + Math.random() * 80_000_000));
  await admin.query(
    `insert into public.profesionales (id, nombre, apellidos, rut, correo, profesion, especialidad, region, comuna)
     values ($1, 'Ana', 'Pérez', $2, $3, 'medico', 'Medicina general', 'Valparaíso', 'Viña del Mar')`,
    [id, rut + 'K', `${id}@prueba.cl`],
  );
  return { id, cab: { Authorization: `Bearer tok:${id}:${id}@prueba.cl`, 'Content-Type': 'application/json' } };
}

export const AUDIOS = {
  'audio/mpeg': Buffer.concat([Buffer.from('ID3'), Buffer.alloc(200)]),
  'audio/wav': Buffer.concat([Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ', 'latin1'), Buffer.alloc(200)]),
  'audio/ogg': Buffer.concat([Buffer.from('OggS'), Buffer.alloc(200)]),
  'audio/webm': Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(200)]),
  'audio/mp4': Buffer.concat([Buffer.from([0, 0, 0, 0x20]), Buffer.from('ftypM4A '), Buffer.alloc(200)]),
  'audio/flac': Buffer.concat([Buffer.from('fLaC'), Buffer.alloc(200)]),
};
