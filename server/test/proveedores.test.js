import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { AUDIOS, BUCKET, S3Falso, TranscribeFalso, URL_BD, clienteLambda, levantar, poolApp, poolWorker, prepararBd, profesional } from './apoyo.js';
import { armarPrompt, leerTerminos, promptDesdeArchivo, MAX_CARACTERES } from '../src/proveedores/transcripcion/vocabulario.js';
import { crearProveedorGroq } from '../src/proveedores/transcripcion/groq.js';
import { crearProveedores, claveDesdeSecreto } from '../src/proveedores/index.js';
import { crearInformeGroq } from '../src/proveedores/informe/proveedores.js';
import { estructurarInforme, extraerJson } from '../src/proveedores/informe/index.js';
import { ErrorProveedor } from '../src/proveedores/errores.js';
import { procesarUno } from '../src/tareas/transcriptor.js';
import { barrer } from '../src/tareas/barrer.js';
import { procesarMensaje } from '../lambda/transcripciones/procesar.mjs';
import { usarPool } from '../src/db.js';

const configBase = (extra = {}) => ({
  transcripcion: {
    bucketAudios: BUCKET,
    opciones: { idioma: 'es-US', vocabulario: 'dictasalud-medico' },
    proveedor: 'aws',
    respaldo: null,
    ...extra.transcripcion,
  },
  informe: { proveedor: 'bedrock', bedrockModelo: null, ...extra.informe },
  groq: { secretId: 'dictasalud/groq', modeloStt: 'whisper-large-v3', modeloInforme: 'qwen/qwen3.8-27b', prompt: 'Prompt de prueba.' },
});

/** fetch falso: guarda cada petición y responde lo que diga `respuesta`. */
function fetchFalso(respuesta) {
  const llamadas = [];
  const f = async (url, init) => {
    llamadas.push({ url, init });
    const r = typeof respuesta === 'function' ? respuesta(llamadas.length) : respuesta;
    return new Response(typeof r.body === 'string' ? r.body : JSON.stringify(r.body ?? {}), {
      status: r.status ?? 200,
      headers: r.headers ?? {},
    });
  };
  f.llamadas = llamadas;
  return f;
}

test('el prompt de Whisper sale del vocabulario de Transcribe y respeta el límite', () => {
  const p = promptDesdeArchivo();
  assert.ok(p.length <= MAX_CARACTERES, `largo ${p.length}`);
  assert.match(p, /^Dictado clínico en español de Chile/);
  assert.match(p, /paracetamol/);
  assert.match(p, /\.$/);
  const terminos = leerTerminos('Phrase\tIPA\tSoundsLike\tDisplayAs\nU.C.I.\t\t\tUCI\nácido-clavulánico\t\t\t\n');
  assert.deepEqual(terminos, ['ácido clavulánico', 'UCI']);
  assert.equal(armarPrompt([], 200), 'Dictado clínico en español de Chile, con dosis en mg, mEq/L, mg/dL y pg/mL.');
});

test('Groq Whisper: envía URL firmada, prompt y modelo, y valida la respuesta', async () => {
  const f = fetchFalso({ body: { text: '  Paciente con disnea.  ', duration: 104.37 } });
  const groq = crearProveedorGroq({
    bucket: BUCKET,
    obtenerClave: async () => 'gsk_prueba',
    prompt: 'Términos: furosemida.',
    fetch: f,
    firmarLectura: async (clave) => `https://s3.example/${clave}?firma=1`,
  });
  assert.equal(groq.modo, 'worker');
  assert.equal(groq.externo, true);
  const r = await groq.transcribir({ claveAudio: 'audios/p/1.ogg' });
  assert.deepEqual(r, { texto: 'Paciente con disnea.', duracion: 104.37 });
  const { url, init } = f.llamadas[0];
  assert.equal(url, 'https://api.groq.com/openai/v1/audio/transcriptions');
  assert.equal(init.headers.Authorization, 'Bearer gsk_prueba');
  assert.equal(init.body.get('model'), 'whisper-large-v3');
  assert.equal(init.body.get('url'), 'https://s3.example/audios/p/1.ogg?firma=1');
  assert.equal(init.body.get('prompt'), 'Términos: furosemida.');
  assert.equal(init.body.get('language'), 'es');
  assert.equal(init.body.get('file'), null);
});

test('Groq Whisper: 429 se reintenta, 400 no, y una respuesta rara es inválida', async () => {
  const crear = (respuesta) =>
    crearProveedorGroq({ bucket: BUCKET, obtenerClave: async () => 'k', fetch: fetchFalso(respuesta), firmarLectura: async () => 'u' });
  await assert.rejects(crear({ status: 429, headers: { 'retry-after': '12' } }).transcribir({ claveAudio: 'a' }), (e) =>
    e instanceof ErrorProveedor && e.reintentable && e.esperaSeg === 12 && e.codigo === 'groq_http_429');
  await assert.rejects(crear({ status: 503 }).transcribir({ claveAudio: 'a' }), (e) => e.reintentable);
  await assert.rejects(crear({ status: 400 }).transcribir({ claveAudio: 'a' }), (e) => !e.reintentable);
  await assert.rejects(crear({ body: { text: 5 } }).transcribir({ claveAudio: 'a' }), (e) => e.codigo === 'groq_respuesta_invalida');
  const red = crearProveedorGroq({
    bucket: BUCKET,
    obtenerClave: async () => 'k',
    fetch: async () => { throw Object.assign(new Error('x'), { name: 'TimeoutError' }); },
    firmarLectura: async () => 'u',
  });
  await assert.rejects(red.transcribir({ claveAudio: 'a' }), (e) => e.reintentable && e.codigo === 'groq_tiempo_agotado');
});

test('registro de proveedores: valida la configuración y entrega el activo', () => {
  assert.throws(() => crearProveedores({ config: configBase({ transcripcion: { proveedor: 'otro' } }) }), /TRANSCRIPCION_PROVEEDOR/);
  assert.throws(() => crearProveedores({ config: configBase({ informe: { proveedor: 'x' } }) }), /INFORME_PROVEEDOR/);
  const p = crearProveedores({ config: configBase({ transcripcion: { proveedor: 'groq', respaldo: 'aws' } }), transcribe: new TranscribeFalso() });
  assert.equal(p.activo, 'groq');
  assert.equal(p.transcripcion().nombre, 'groq');
  assert.equal(p.transcripcion('aws').nombre, 'aws');
  assert.equal(p.respaldo, 'aws');
  assert.equal(p.informe('groq').modelo, 'qwen/qwen3.8-27b');
  assert.throws(() => p.informe('bedrock'), /BEDROCK_MODELO_INFORME/);
  const mismo = crearProveedores({ config: configBase({ transcripcion: { respaldo: 'aws' } }) });
  assert.equal(mismo.respaldo, null);
});

test('la API key de Groq se lee de Secrets Manager y se guarda un rato', async () => {
  let lecturas = 0;
  const secretos = { send: async () => (lecturas++, { SecretString: JSON.stringify({ api_key: 'gsk_x' }) }) };
  const clave = claveDesdeSecreto(secretos, 'dictasalud/groq');
  assert.equal(await clave(), 'gsk_x');
  assert.equal(await clave(), 'gsk_x');
  assert.equal(lecturas, 1);
  const vacio = claveDesdeSecreto({ send: async () => ({ SecretString: '{}' }) }, 's');
  await assert.rejects(vacio(), /api_key/);
});

test('informe: extrae el JSON aunque venga con razonamiento o cercas', () => {
  assert.deepEqual(extraerJson('<think>pienso</think>\n```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extraerJson('Aquí va: {"a":{"b":[1]}} listo'), { a: { b: [1] } });
  assert.throws(() => extraerJson('nada'));
  assert.throws(() => extraerJson('[1,2]'));
});

test('informe con Groq (Qwen): pide JSON y reintenta una vez si sale mal', async () => {
  const respuestas = ['{roto', '{"diagnostico":["IC descompensada"]}'];
  const f = fetchFalso((n) => ({ body: { choices: [{ message: { content: respuestas[n - 1] } }] } }));
  const groq = crearInformeGroq({ obtenerClave: async () => 'k', fetch: f });
  const r = await estructurarInforme(groq, { sistema: 'Reglas', texto: 'Transcripción', validar: (o) => (assert.ok(o.diagnostico), o) });
  assert.deepEqual(r, { informe: { diagnostico: ['IC descompensada'] }, proveedor: 'groq', modelo: 'qwen/qwen3.8-27b' });
  assert.equal(f.llamadas.length, 2);
  const cuerpo = JSON.parse(f.llamadas[0].init.body);
  assert.equal(cuerpo.model, 'qwen/qwen3.8-27b');
  assert.deepEqual(cuerpo.response_format, { type: 'json_object' });
  assert.equal(cuerpo.messages[0].role, 'system');

  const siempreMal = crearInformeGroq({ obtenerClave: async () => 'k', fetch: fetchFalso({ body: { choices: [{ message: { content: 'no' } }] } }) });
  await assert.rejects(estructurarInforme(siempreMal, { sistema: 's', texto: 't' }), (e) => e.codigo === 'informe_invalido');
});

describe('Groq de punta a punta (API, worker, Lambda y barrido)', { skip: !URL_BD && 'falta TEST_DATABASE_URL' }, () => {
  let admin, pool, worker, ctx, lambda, resultadoGroq;

  // Proveedor Groq falso: responde lo que diga resultadoGroq (objeto o error).
  const groqFalso = {
    nombre: 'groq',
    modo: 'worker',
    externo: true,
    iniciar: async () => ({ nombreJob: null, claveResultado: null }),
    transcribir: async () => {
      if (resultadoGroq instanceof Error) throw resultadoGroq;
      return resultadoGroq;
    },
    estado: async () => null,
    limpiar: async () => {},
  };
  const registro = (transcribe, respaldo = null) => {
    const real = crearProveedores({ config: configBase({ transcripcion: { proveedor: 'groq', respaldo } }), transcribe });
    return { ...real, transcripcion: (n = 'groq') => (n === 'groq' ? groqFalso : real.transcripcion(n)) };
  };

  before(async () => {
    admin = await prepararBd();
    pool = poolApp();
    worker = poolWorker();
    lambda = clienteLambda();
    await lambda.connect();
  });
  after(async () => {
    await ctx?.servidor.close();
    await lambda?.end();
    await worker?.end();
    await pool?.end();
    await admin?.end();
  });
  beforeEach(async () => {
    await ctx?.servidor.close();
    await admin.query('truncate public.transcripciones, public.consumo_transcripcion, public.profesionales cascade');
    resultadoGroq = { texto: 'Paciente con disnea.', duracion: 104.37 };
    ctx = await levantar(pool, {}, ({ transcribe }) => registro(transcribe));
  });

  const fila = async (id) =>
    (await admin.query('select estado, proveedor, nombre_job, clave_resultado, texto, duracion_seg, motivo_fallo, intentos from public.transcripciones where id=$1', [id])).rows[0];

  async function iniciarConGroq() {
    const { cab } = await profesional(admin);
    const r = await fetch(`${ctx.base}/transcripciones`, {
      method: 'POST',
      headers: cab,
      body: JSON.stringify({ content_type: 'audio/ogg', tamano_bytes: 1000 }),
    });
    const datos = await r.json();
    ctx.s3.poner(datos.subida.campos.key, AUDIOS['audio/ogg'], 'audio/ogg');
    const ri = await fetch(`${ctx.base}/transcripciones/${datos.id}/iniciar`, { method: 'POST', headers: cab });
    assert.equal(ri.status, 202);
    return { id: datos.id, cab };
  }

  test('con TRANSCRIPCION_PROVEEDOR=groq, la API encola y el worker guarda el texto', async () => {
    const { id, cab } = await iniciarConGroq();
    assert.equal(ctx.transcribe.trabajos.length, 0); // no se llamó a Transcribe
    let f = await fila(id);
    assert.equal(f.estado, 'procesando');
    assert.equal(f.proveedor, 'groq');
    assert.equal(f.nombre_job, null);

    // La Lambda de Transcribe no toca filas de Groq (no tienen nombre_job).
    const ev = JSON.stringify({ source: 'aws.transcribe', detail: { TranscriptionJobName: `dictasalud-${id}`, TranscriptionJobStatus: 'COMPLETED' } });
    await assert.rejects(procesarMensaje(ev, { db: lambda, s3: new S3Falso(), bucket: BUCKET }));

    usarPool(worker);
    assert.equal(await procesarUno({ provs: registro(ctx.transcribe) }), 'completada');
    assert.equal(await procesarUno({ provs: registro(ctx.transcribe) }), 'vacio');
    f = await fila(id);
    assert.equal(f.estado, 'completada');
    assert.equal(f.texto, 'Paciente con disnea.');
    assert.equal(Number(f.duracion_seg), 104.37);
    usarPool(pool);
    const det = await (await fetch(`${ctx.base}/transcripciones/${id}`, { headers: cab })).json();
    assert.equal(det.texto, 'Paciente con disnea.');
  });

  test('un 429 deja la fila para más tarde; tras 3 intentos pasa al respaldo AWS', async () => {
    const { id } = await iniciarConGroq();
    usarPool(worker);
    resultadoGroq = new ErrorProveedor('groq_http_429', { reintentable: true, esperaSeg: 1 });
    const provs = registro(ctx.transcribe, 'aws');
    assert.equal(await procesarUno({ provs }), 'reintento');
    assert.equal(await procesarUno({ provs }), 'vacio'); // aún no vence la espera
    for (let i = 0; i < 2; i++) {
      await admin.query('update public.transcripciones set reintentar_en = now() where id = $1', [id]);
      const r = await procesarUno({ provs });
      assert.equal(r, i === 0 ? 'reintento' : 'respaldo');
    }
    const f = await fila(id);
    assert.equal(f.estado, 'procesando');
    assert.equal(f.proveedor, 'aws');
    assert.equal(f.nombre_job, `dictasalud-${id}`);
    assert.equal(ctx.transcribe.trabajos.length, 1);
    assert.equal(ctx.transcribe.trabajos[0].MediaFormat, 'ogg');
  });

  test('sin respaldo, un error definitivo deja la transcripción fallida y libera la cuota', async () => {
    const { id } = await iniciarConGroq();
    usarPool(worker);
    resultadoGroq = new ErrorProveedor('groq_respuesta_invalida');
    assert.equal(await procesarUno({ provs: registro(ctx.transcribe) }), 'fallida');
    const f = await fila(id);
    assert.equal(f.estado, 'fallida');
    assert.equal(f.motivo_fallo, 'resultado_invalido');
  });

  test('el barrido cierra trabajos de Groq atascados por más de 1 hora', async () => {
    const { id } = await iniciarConGroq();
    await admin.query("update public.transcripciones set iniciado_en = now() - interval '2 hours' where id = $1", [id]);
    usarPool(pool); // el barrido corre como la API
    const r = await barrer({ s3: new S3Falso(), transcribe: new TranscribeFalso(), bucket: BUCKET });
    assert.equal(r.fallidas, 1);
    assert.equal((await fila(id)).motivo_fallo, 'tiempo_agotado');
  });

  test('volver a AWS: las nuevas van a Transcribe y las de Groq en curso terminan con Groq', async () => {
    const { id: deGroq } = await iniciarConGroq();
    await ctx.servidor.close();
    usarPool(pool);
    ctx = await levantar(pool); // TRANSCRIPCION_PROVEEDOR=aws (registro por defecto)
    const { cab } = await profesional(admin);
    const datos = await (await fetch(`${ctx.base}/transcripciones`, {
      method: 'POST', headers: cab, body: JSON.stringify({ content_type: 'audio/mpeg', tamano_bytes: 1000 }),
    })).json();
    ctx.s3.poner(datos.subida.campos.key, AUDIOS['audio/mpeg'], 'audio/mpeg');
    assert.equal((await fetch(`${ctx.base}/transcripciones/${datos.id}/iniciar`, { method: 'POST', headers: cab })).status, 202);
    assert.equal((await fila(datos.id)).proveedor, 'aws');
    assert.equal(ctx.transcribe.trabajos.length, 1);

    usarPool(worker);
    assert.equal(await procesarUno({ provs: registro(ctx.transcribe) }), 'completada');
    assert.equal((await fila(deGroq)).estado, 'completada');
    assert.equal((await fila(datos.id)).estado, 'procesando'); // la de AWS la cierra la Lambda
  });

  test('dos workers a la vez no toman la misma fila', async () => {
    await iniciarConGroq();
    usarPool(worker);
    const provs = registro(ctx.transcribe);
    const r = await Promise.all([procesarUno({ provs }), procesarUno({ provs })]);
    assert.deepEqual(r.sort(), ['completada', 'vacio']);
  });
});

