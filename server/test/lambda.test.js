import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { S3Falso, TranscribeFalso, URL_BD, clienteLambda, prepararBd, profesional, poolApp } from './apoyo.js';
import { extraer, MAX_BYTES_JSON } from '../lambda/transcripciones/resultado.mjs';
import { procesarMensaje, Reintentar } from '../lambda/transcripciones/procesar.mjs';
import { barrer } from '../src/tareas/barrer.js';
import { usarPool } from '../src/db.js';

const BUCKET = 'audios-prueba';
const json = (texto = 'Paciente con fiebre.', fin = '12.34') =>
  JSON.stringify({ results: { transcripts: [{ transcript: texto }], items: [{ start_time: '0.1', end_time: fin }] } });
const evento = (id, estado = 'COMPLETED', source = 'aws.transcribe') =>
  JSON.stringify({ source, 'detail-type': 'Transcribe Job State Change', detail: { TranscriptionJobName: `dictasalud-${id}`, TranscriptionJobStatus: estado } });

test('extraer valida el JSON de Transcribe', () => {
  assert.deepEqual(extraer(Buffer.from(json())), { texto: 'Paciente con fiebre.', duracion: 12.34 });
  assert.throws(() => extraer(Buffer.from('no json')));
  assert.throws(() => extraer(Buffer.from('{"results":{}}')));
  assert.throws(() => extraer(Buffer.from('{"results":{"transcripts":[{"transcript":5}]}}')));
  assert.throws(() => extraer(Buffer.alloc(MAX_BYTES_JSON + 1)));
});

describe('Lambda y barrido', { skip: !URL_BD && 'falta TEST_DATABASE_URL' }, () => {
  let admin, lambda, pool, s3;
  before(async () => {
    admin = await prepararBd();
    lambda = clienteLambda();
    await lambda.connect();
    pool = poolApp();
  });
  after(async () => {
    await lambda?.end();
    await pool?.end();
    await admin?.end();
  });
  beforeEach(async () => {
    await admin.query('truncate public.transcripciones, public.profesionales cascade');
    s3 = new S3Falso();
  });

  async function fila(estado = 'procesando', edad = '0 minutes') {
    const { id: prof } = await profesional(admin);
    const id = randomUUID();
    await admin.query(
      `insert into public.transcripciones (id, profesional_id, estado, clave_audio, clave_resultado, nombre_job, content_type, creado_en, iniciado_en)
       values ($1, $2, $3, $4, $5, $6, 'audio/mpeg', now() - $7::interval, now() - $7::interval)`,
      [id, prof, estado, `audios/${prof}/${id}.mp3`, `transcripciones/${prof}/${id}.json`, `dictasalud-${id}`, edad],
    );
    return { id, prof };
  }
  const estado = async (id) => (await admin.query('select estado, texto, duracion_seg, motivo_fallo from public.transcripciones where id=$1', [id])).rows[0];
  const procesar = (cuerpo) => procesarMensaje(cuerpo, { db: lambda, s3, bucket: BUCKET });

  test('guarda el texto y es idempotente', async () => {
    const { id, prof } = await fila();
    s3.poner(`transcripciones/${prof}/${id}.json`, json(), 'application/json');
    assert.equal(await procesar(evento(id)), 'completada');
    const e = await estado(id);
    assert.equal(e.estado, 'completada');
    assert.equal(e.texto, 'Paciente con fiebre.');
    assert.equal(Number(e.duracion_seg), 12.34);
    assert.equal(await procesar(evento(id)), 'ignorado');
  });

  test('trabajo fallido', async () => {
    const { id } = await fila();
    assert.equal(await procesar(evento(id, 'FAILED')), 'fallida');
    assert.equal((await estado(id)).motivo_fallo, 'transcribe_fallo');
  });

  test('JSON inválido marca fallida', async () => {
    const { id, prof } = await fila();
    s3.poner(`transcripciones/${prof}/${id}.json`, 'basura', 'application/json');
    assert.equal(await procesar(evento(id)), 'fallida');
    assert.equal((await estado(id)).motivo_fallo, 'resultado_invalido');
  });

  test('ignora mensajes ajenos', async () => {
    for (const cuerpo of ['{}', 'basura', evento(randomUUID(), 'COMPLETED', 'otra.fuente'),
      JSON.stringify({ source: 'aws.transcribe', detail: { TranscriptionJobName: 'otro-job', TranscriptionJobStatus: 'COMPLETED' } })]) {
      assert.equal(await procesar(cuerpo), 'ignorado');
    }
  });

  test('reintenta si la fila aún no existe o falta el resultado', async () => {
    await assert.rejects(procesar(evento(randomUUID())), Reintentar);
    const { id } = await fila();
    await assert.rejects(procesar(evento(id)));
    assert.equal((await estado(id)).estado, 'procesando');
  });

  test('permisos mínimos de dictasalud_lambda', async () => {
    await fila();
    await assert.rejects(lambda.query('select clave_audio from public.transcripciones'), /permission denied/);
    await assert.rejects(lambda.query('delete from public.transcripciones'), /permission denied/);
    await assert.rejects(lambda.query('select * from public.profesionales'), /permission denied/);
  });

  test('barrido: expira subidas abandonadas y cierra trabajos atascados', async () => {
    usarPool(pool);
    const transcribe = new TranscribeFalso();
    const vieja = await fila('pendiente_subida', '2 hours');
    s3.poner(`audios/${vieja.prof}/${vieja.id}.mp3`, 'x', 'audio/mpeg');
    const nueva = await fila('pendiente_subida', '10 minutes');
    const atascada = await fila('procesando', '3 hours');
    const enCurso = await fila('procesando', '3 hours');
    transcribe.estados.set(`dictasalud-${enCurso.id}`, 'IN_PROGRESS');
    const reciente = await fila('procesando', '30 minutes');

    assert.deepEqual(await barrer({ s3, transcribe, bucket: BUCKET }), { expiradas: 1, fallidas: 1 });
    assert.equal((await estado(vieja.id)).estado, 'expirada');
    assert.equal(s3.objetos.size, 0);
    assert.equal((await estado(nueva.id)).estado, 'pendiente_subida');
    assert.equal((await estado(atascada.id)).estado, 'fallida');
    assert.equal((await estado(enCurso.id)).estado, 'procesando');
    assert.equal((await estado(reciente.id)).estado, 'procesando');
  });
});
