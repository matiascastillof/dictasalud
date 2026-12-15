import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { AUDIOS, BUCKET, URL_BD, levantar, poolApp, prepararBd, profesional } from './apoyo.js';
import { esAudio } from '../src/transcripcion/audio.js';

test('esAudio reconoce cada formato y rechaza otros archivos', () => {
  for (const [tipo, buf] of Object.entries(AUDIOS)) assert.ok(esAudio(buf, tipo), tipo);
  assert.ok(!esAudio(Buffer.from('MZ\x90\x00 ejecutable'), 'audio/mpeg'));
  assert.ok(!esAudio(AUDIOS['audio/ogg'], 'audio/mpeg'));
  assert.ok(!esAudio(Buffer.alloc(2), 'audio/wav'));
  assert.ok(!esAudio(AUDIOS['audio/mpeg'], 'text/html'));
});

describe('API /transcripciones', { skip: !URL_BD && 'falta TEST_DATABASE_URL' }, () => {
  let admin, pool, ctx;

  before(async () => {
    admin = await prepararBd();
    pool = poolApp();
  });
  after(async () => {
    await pool?.end();
    await admin?.end();
  });
  beforeEach(async () => {
    await ctx?.servidor.close();
    await admin.query('truncate public.transcripciones, public.consumo_transcripcion, public.profesionales cascade');
    ctx = await levantar(pool);
  });
  after(() => ctx?.servidor.close());

  const pedir = (ruta, cab, opciones = {}) =>
    fetch(`${ctx.base}${ruta}`, { headers: cab, ...opciones, body: opciones.json ? JSON.stringify(opciones.json) : undefined });
  const crear = (cab, json = { content_type: 'audio/mpeg', tamano_bytes: 1000 }) =>
    pedir('/transcripciones', cab, { method: 'POST', json });
  const subir = (datos, buf, tipo = 'audio/mpeg') => ctx.s3.poner(datos.subida.campos.key, buf, tipo);
  const iniciar = (cab, id) => pedir(`/transcripciones/${id}/iniciar`, cab, { method: 'POST' });

  test('flujo completo: crear, subir, iniciar, ver', async () => {
    const { id: prof, cab } = await profesional(admin);
    const r = await crear(cab);
    assert.equal(r.status, 201);
    const datos = await r.json();
    assert.equal(datos.estado, 'pendiente_subida');
    assert.equal(datos.expira_en, 120);
    assert.equal(datos.subida.campos.key, `audios/${prof}/${datos.id}.mp3`);
    assert.match(datos.subida.url, /audios-prueba/);

    // La política firmada fija clave, tipo y tamaño máximo.
    const politica = JSON.parse(Buffer.from(datos.subida.campos.Policy, 'base64').toString());
    assert.deepEqual(politica.conditions.find((c) => c[0] === 'content-length-range'), ['content-length-range', 1, 100 * 1024 * 1024]);
    assert.ok(politica.conditions.some((c) => c[0] === 'eq' && c[1] === '$key' && c[2] === datos.subida.campos.key));
    assert.ok(politica.conditions.some((c) => c[0] === 'eq' && c[1] === '$Content-Type' && c[2] === 'audio/mpeg'));

    subir(datos, AUDIOS['audio/mpeg']);
    const ri = await iniciar(cab, datos.id);
    assert.equal(ri.status, 202);
    assert.deepEqual(await ri.json(), { id: datos.id, estado: 'procesando' });
    const job = ctx.transcribe.trabajos[0];
    assert.equal(job.TranscriptionJobName, `dictasalud-${datos.id}`);
    assert.equal(job.LanguageCode, 'es-US');
    assert.equal(job.MediaFormat, 'mp3');
    assert.equal(job.Media.MediaFileUri, `s3://${BUCKET}/audios/${prof}/${datos.id}.mp3`);
    assert.equal(job.OutputKey, `transcripciones/${prof}/${datos.id}.json`);
    assert.deepEqual(job.Settings, { VocabularyName: 'dictasalud-medico' });

    assert.equal((await iniciar(cab, datos.id)).status, 409);

    await admin.query(
      `update public.transcripciones set estado='completada', texto='Paciente con cefalea.', duracion_seg=12.5 where id=$1`,
      [datos.id],
    );
    const det = await (await pedir(`/transcripciones/${datos.id}`, cab)).json();
    assert.equal(det.texto, 'Paciente con cefalea.');
    assert.equal(det.error, null);
    assert.ok(!('clave_audio' in det) && !('nombre_job' in det) && !('motivo_fallo' in det));
  });

  test('respuestas con no-store y 403 de S3 se informa como audio no subido', async () => {
    const { cab } = await profesional(admin);
    const r = await crear(cab);
    assert.equal(r.headers.get('cache-control'), 'no-store');
    const d = await r.json();
    const original = ctx.s3.send.bind(ctx.s3);
    ctx.s3.send = async (cmd) => {
      if (cmd.constructor.name === 'HeadObjectCommand') throw Object.assign(new Error('x'), { name: '403', $metadata: { httpStatusCode: 403 } });
      return original(cmd);
    };
    const ri = await iniciar(cab, d.id);
    assert.equal(ri.status, 422);
    assert.equal((await ri.json()).codigo, 'audio_no_subido');
  });

  test('sin sesión responde 401', async () => {
    assert.equal((await pedir('/transcripciones', {})).status, 401);
    assert.equal((await pedir('/transcripciones', { Authorization: 'Bearer falso' })).status, 401);
  });

  test('sin ficha no puede crear', async () => {
    const r = await crear({ Authorization: 'Bearer tok:7b0c7b4e-0000-4000-8000-000000000000:x@y.cl', 'Content-Type': 'application/json' });
    assert.equal(r.status, 403);
    assert.equal((await r.json()).codigo, 'sin_perfil');
  });

  test('valida tipo, tamaño y campos', async () => {
    const { cab } = await profesional(admin);
    assert.equal((await crear(cab, { content_type: 'application/x-msdownload', tamano_bytes: 10 })).status, 415);
    assert.equal((await crear(cab, { content_type: 'audio/x-wav', tamano_bytes: 10 })).status, 415);
    assert.equal((await crear(cab, { content_type: 'audio/mpeg', tamano_bytes: 0 })).status, 400);
    assert.equal((await crear(cab, { content_type: 'audio/mpeg', tamano_bytes: 100 * 1024 * 1024 + 1 })).status, 413);
    const extra = await crear(cab, { content_type: 'audio/mpeg', tamano_bytes: 10, profesional_id: 'otro' });
    assert.equal(extra.status, 400);
  });

  test('un profesional no ve, inicia ni borra transcripciones de otro', async () => {
    const a = await profesional(admin);
    const b = await profesional(admin);
    const datos = await (await crear(a.cab)).json();
    subir(datos, AUDIOS['audio/mpeg']);
    assert.equal((await pedir(`/transcripciones/${datos.id}`, b.cab)).status, 404);
    assert.equal((await iniciar(b.cab, datos.id)).status, 404);
    assert.equal((await pedir(`/transcripciones/${datos.id}`, b.cab, { method: 'DELETE' })).status, 404);
    assert.deepEqual((await (await pedir('/transcripciones', b.cab)).json()).items, []);
    assert.equal(ctx.transcribe.trabajos.length, 0);
    assert.equal((await pedir(`/transcripciones/${datos.id}`, a.cab)).status, 200);
  });

  test('la base impide una clave de S3 de otro profesional', async () => {
    const a = await profesional(admin);
    const b = await profesional(admin);
    await assert.rejects(
      admin.query(
        `insert into public.transcripciones (id, profesional_id, clave_audio, content_type)
         values (gen_random_uuid(), $1, $2, 'audio/mpeg')`,
        [a.id, `audios/${b.id}/x.mp3`],
      ),
      /check constraint/,
    );
  });

  test('id con formato inválido responde 404', async () => {
    const { cab } = await profesional(admin);
    assert.equal((await pedir('/transcripciones/no-es-uuid', cab)).status, 404);
    assert.equal((await pedir("/transcripciones/1' or '1'='1", cab)).status, 404);
  });

  test('iniciar sin audio subido → 422', async () => {
    const { cab } = await profesional(admin);
    const datos = await (await crear(cab)).json();
    const r = await iniciar(cab, datos.id);
    assert.equal(r.status, 422);
    assert.equal((await r.json()).codigo, 'audio_no_subido');
  });

  test('rechaza un archivo que no es audio o con otro tipo', async () => {
    const { cab } = await profesional(admin);
    const d1 = await (await crear(cab)).json();
    subir(d1, Buffer.from('MZ\x90\x00 programa'));
    assert.equal((await iniciar(cab, d1.id)).status, 422);
    const d2 = await (await crear(cab)).json();
    subir(d2, AUDIOS['audio/mpeg'], 'text/html');
    assert.equal((await iniciar(cab, d2.id)).status, 422);
    assert.equal(ctx.transcribe.trabajos.length, 0);
  });

  test('acepta todos los formatos', async () => {
    const { cab } = await profesional(admin);
    await ctx.servidor.close();
    ctx = await levantar(pool, { cuotaConcurrente: 10 });
    for (const [tipo, buf] of Object.entries(AUDIOS)) {
      const d = await (await crear(cab, { content_type: tipo, tamano_bytes: buf.length })).json();
      subir(d, buf, tipo);
      assert.equal((await iniciar(cab, d.id)).status, 202, tipo);
    }
  });

  test('si Transcribe falla: 503, la fila no cambia y se puede reintentar', async () => {
    const { cab } = await profesional(admin);
    const d = await (await crear(cab)).json();
    subir(d, AUDIOS['audio/mpeg']);
    ctx.transcribe.fallar = Object.assign(new Error('lento'), { name: 'ThrottlingException', $metadata: {} });
    const r = await iniciar(cab, d.id);
    assert.equal(r.status, 503);
    const body = await r.json();
    assert.ok(!JSON.stringify(body).includes('Throttling'));
    const { rows } = await admin.query('select estado from public.transcripciones where id=$1', [d.id]);
    assert.equal(rows[0].estado, 'pendiente_subida');
    ctx.transcribe.fallar = Object.assign(new Error('ya existe'), { name: 'ConflictException', $metadata: {} });
    assert.equal((await iniciar(cab, d.id)).status, 202);
  });

  test('cuota diaria: no se evade borrando', async () => {
    await ctx.servidor.close();
    ctx = await levantar(pool, { cuotaDiaria: 3 });
    const { cab } = await profesional(admin);
    const estados = [];
    for (let i = 0; i < 4; i++) {
      const r = await crear(cab);
      estados.push(r.status);
      if (r.status === 201) {
        const { id } = await r.json();
        assert.equal((await pedir(`/transcripciones/${id}`, cab, { method: 'DELETE' })).status, 204);
      }
    }
    assert.deepEqual(estados, [201, 201, 201, 429]);
    const otro = await profesional(admin);
    assert.equal((await crear(otro.cab)).status, 201);
  });

  test('cuota diaria con peticiones simultáneas', async () => {
    await ctx.servidor.close();
    ctx = await levantar(pool, { cuotaDiaria: 5 });
    const { cab } = await profesional(admin);
    const estados = await Promise.all(Array.from({ length: 10 }, () => crear(cab).then((r) => r.status)));
    // Las simultáneas reciben 429 al instante (no esperan el bloqueo): nunca se pasa de la cuota.
    assert.ok(estados.every((s) => s === 201 || s === 429));
    const { rows } = await admin.query('select count(*)::int n from public.transcripciones');
    assert.equal(rows[0].n, estados.filter((s) => s === 201).length);
    assert.ok(rows[0].n >= 1 && rows[0].n <= 5);
    for (let i = rows[0].n; i < 5; i++) assert.equal((await crear(cab)).status, 201);
    assert.equal((await crear(cab)).status, 429);
  });

  test('cuota de transcripciones en proceso', async () => {
    const { cab } = await profesional(admin);
    const estados = [];
    for (let i = 0; i < 3; i++) {
      const d = await (await crear(cab)).json();
      subir(d, AUDIOS['audio/mpeg']);
      estados.push((await iniciar(cab, d.id)).status);
    }
    assert.deepEqual(estados, [202, 202, 429]);
  });

  test('listado paginado y propio', async () => {
    const { cab } = await profesional(admin);
    const ids = [];
    for (let i = 0; i < 5; i++) ids.push((await (await crear(cab)).json()).id);
    const vistos = [];
    let cursor = null;
    do {
      const q = cursor ? `?limite=2&cursor=${cursor}` : '?limite=2';
      const r = await (await pedir(`/transcripciones${q}`, cab)).json();
      vistos.push(...r.items.map((i) => i.id));
      for (const it of r.items) assert.deepEqual(Object.keys(it).sort(), ['creado_en', 'duracion_seg', 'estado', 'finalizado_en', 'id', 'iniciado_en']);
      cursor = r.siguiente;
    } while (cursor);
    assert.deepEqual([...vistos].sort(), [...ids].sort());
    assert.equal((await pedir('/transcripciones?limite=500', cab)).status, 400);
    assert.equal((await pedir('/transcripciones?otro=1', cab)).status, 400);
    const malo = Buffer.from("2026-01-01'; drop table x;--|z").toString('base64url');
    assert.equal((await pedir(`/transcripciones?cursor=${malo}`, cab)).status, 400);
  });

  test('borrar elimina fila y archivos; no mientras se procesa', async () => {
    const { cab } = await profesional(admin);
    const d = await (await crear(cab)).json();
    subir(d, AUDIOS['audio/mpeg']);
    ctx.s3.poner(`transcripciones/${(await admin.query('select profesional_id from public.transcripciones where id=$1', [d.id])).rows[0].profesional_id}/${d.id}.json`, '{}', 'application/json');
    assert.equal((await pedir(`/transcripciones/${d.id}`, cab, { method: 'DELETE' })).status, 204);
    assert.equal(ctx.s3.objetos.size, 0); // audio y resultado
    assert.deepEqual(ctx.transcribe.borrados, [`dictasalud-${d.id}`]);
    assert.equal((await pedir(`/transcripciones/${d.id}`, cab)).status, 404);

    const d2 = await (await crear(cab)).json();
    subir(d2, AUDIOS['audio/mpeg']);
    await iniciar(cab, d2.id);
    assert.equal((await pedir(`/transcripciones/${d2.id}`, cab, { method: 'DELETE' })).status, 409);
  });

  // Prueba de carga 2026-12-15: con la transacción abierta mientras AWS frenaba DeleteTranscriptionJob,
  // PostgreSQL cortó la conexión (25P03) y la API se cayó. Las llamadas a AWS van sin transacción.
  const sinTransaccionAbierta = async () => {
    const { rows } = await admin.query(
      "select count(*)::int n from pg_stat_activity where usename = 'dictasalud_app' and state like 'idle in transaction%'",
    );
    return rows[0].n === 0;
  };
  const compuerta = () => {
    let abrir;
    const abierta = new Promise((ok) => (abrir = ok));
    let avisar;
    const llamada = new Promise((ok) => (avisar = ok));
    return { abrir, llamada, esperar: async (cmd) => { avisar(cmd); await abierta; } };
  };

  test('iniciar no deja una transacción abierta mientras llama a Transcribe', async () => {
    const { cab } = await profesional(admin);
    const d = await (await crear(cab)).json();
    subir(d, AUDIOS['audio/mpeg']);
    const g = compuerta();
    ctx.transcribe.antes = g.esperar;
    const pendiente = iniciar(cab, d.id);
    await g.llamada;
    assert.ok(await sinTransaccionAbierta());
    // Mientras se inicia: otra petición igual o un borrado reciben "ocupado", sin esperar.
    const otra = await iniciar(cab, d.id);
    assert.equal(otra.status, 429);
    assert.equal((await otra.json()).codigo, 'ocupado');
    assert.equal((await pedir(`/transcripciones/${d.id}`, cab, { method: 'DELETE' })).status, 429);
    g.abrir();
    assert.equal((await pendiente).status, 202);
    assert.equal(ctx.transcribe.trabajos.length, 1);
  });

  test('la reserva de inicio cuenta para la cuota en proceso y se libera si AWS falla', async () => {
    const { cab } = await profesional(admin);
    const ds = [];
    for (let i = 0; i < 3; i++) {
      const d = await (await crear(cab)).json();
      subir(d, AUDIOS['audio/mpeg']);
      ds.push(d);
    }
    assert.equal((await iniciar(cab, ds[0].id)).status, 202);
    const g = compuerta();
    ctx.transcribe.antes = g.esperar;
    const segunda = iniciar(cab, ds[1].id);
    await g.llamada;
    // 1 procesando + 1 reservada = cuota de 2 llena
    const r3 = await iniciar(cab, ds[2].id);
    assert.equal(r3.status, 429);
    assert.equal((await r3.json()).codigo, 'cuota_concurrente');
    ctx.transcribe.fallar = Object.assign(new Error('frenado'), { name: 'ThrottlingException', $metadata: {} });
    g.abrir();
    assert.equal((await segunda).status, 503);
    const { rows } = await admin.query('select estado, iniciado_en from public.transcripciones where id = $1', [ds[1].id]);
    assert.deepEqual(rows[0], { estado: 'pendiente_subida', iniciado_en: null });
    ctx.transcribe.antes = null;
    ctx.transcribe.fallar = null;
    assert.equal((await iniciar(cab, ds[1].id)).status, 202);
  });

  test('borrar no retiene la base si Transcribe tarda en borrar el trabajo', async () => {
    const { cab } = await profesional(admin);
    const d = await (await crear(cab)).json();
    subir(d, AUDIOS['audio/mpeg']);
    const g = compuerta();
    ctx.transcribe.antes = g.esperar;
    const pendiente = pedir(`/transcripciones/${d.id}`, cab, { method: 'DELETE' });
    await g.llamada;
    assert.ok(await sinTransaccionAbierta());
    const { rows } = await admin.query('select count(*)::int n from public.transcripciones where id = $1', [d.id]);
    assert.equal(rows[0].n, 0); // la fila ya se borró antes de llamar a Transcribe
    g.abrir();
    assert.equal((await pendiente).status, 204);
  });

  test('detalle de una fallida no expone el motivo interno', async () => {
    const { cab } = await profesional(admin);
    const d = await (await crear(cab)).json();
    await admin.query(`update public.transcripciones set estado='fallida', motivo_fallo='transcribe_fallo', texto='x' where id=$1`, [d.id]);
    const det = await (await pedir(`/transcripciones/${d.id}`, cab)).json();
    assert.equal(det.error, 'transcripcion_fallida');
    assert.equal(det.texto, null);
  });

  test('el usuario de la API no puede escribir el texto ni cambiar el dueño', async () => {
    const { id } = await profesional(admin);
    const c = await pool.connect();
    try {
      await assert.rejects(c.query('update public.transcripciones set texto = $1', ['x']), /permission denied/);
      await assert.rejects(c.query('update public.transcripciones set profesional_id = $1', [id]), /permission denied/);
    } finally {
      c.release();
    }
  });
});
