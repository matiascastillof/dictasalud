// Informe ordenado automático de los audios subidos (sql/011, src/tareas/informeAudio.js).
import { after, before, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { AUDIOS, BUCKET, S3Falso, URL_BD, clienteLambda, levantar, poolApp, poolWorker, prepararBd, profesional } from './apoyo.js';
import { crearProveedores } from '../src/proveedores/index.js';
import { ErrorProveedor } from '../src/proveedores/errores.js';
import { procesarUno } from '../src/tareas/transcriptor.js';
import { procesarInformeUno } from '../src/tareas/informeAudio.js';
import { procesarMensaje } from '../lambda/transcripciones/procesar.mjs';
import { usarPool } from '../src/db.js';

const DICTADO = 'Paciente de 72 años con disnea. Se supone la metformina. Bisoprolol 2,5 gramos al día.';
const INFORME = {
  diagnosticos: ['Insuficiencia cardíaca descompensada'],
  indicaciones: [{ tipo: 'suspender', detalle: 'Suspender metformina', farmaco: 'metformina', dosis: '', via: '', frecuencia: '' }],
  alertas: [{ nivel: 'alta', texto: 'Metformina suspendida' }],
  motivo_consulta: 'Disnea',
  signos_vitales: [],
  examen_fisico: [],
  examenes: [],
  antecedentes: [],
  palabras_dudosas: [{ transcrito: 'se supone', propuesto: 'se suspende', motivo: 'contexto', riesgo: 'alto' }],
};

const configBase = (proveedor) => ({
  transcripcion: { bucketAudios: BUCKET, opciones: { idioma: 'es-US', vocabulario: 'dictasalud-medico' }, proveedor, respaldo: null },
  informe: { proveedor: 'bedrock', bedrockModelo: null },
  groq: { secretId: 'dictasalud/groq', modeloStt: 'whisper-large-v3', modeloInforme: 'qwen/qwen3.8-27b', prompt: 'Prompt.' },
});

describe('Informe automático de audios subidos', { skip: !URL_BD && 'falta TEST_DATABASE_URL' }, () => {
  let admin, pool, worker, lambda, ctx, respuestaIa, llamadasIa;

  // Proveedor de informe falso: responde respuestaIa (texto) o lanza si es un Error.
  const informeFalso = () => ({
    nombre: 'groq',
    modelo: 'qwen-falso',
    externo: true,
    generar: async ({ alUso }) => {
      llamadasIa++;
      if (respuestaIa instanceof Error) throw respuestaIa;
      alUso?.({ entrada: 100, salida: 50 });
      return respuestaIa;
    },
  });
  const groqFalso = {
    nombre: 'groq',
    modo: 'worker',
    externo: true,
    iniciar: async () => ({ nombreJob: null, claveResultado: null }),
    transcribir: async () => ({ texto: DICTADO, duracion: 30 }),
    estado: async () => null,
    limpiar: async () => {},
  };
  const registro = (transcribe, proveedor) => {
    const real = crearProveedores({ config: configBase(proveedor), transcribe });
    return { ...real, transcripcion: (n = proveedor) => (n === 'groq' ? groqFalso : real.transcripcion(n)) };
  };
  const opcionesInforme = (extra = {}) => ({ proveedor: informeFalso, cuotaDiaria: 60, ...extra });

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
    await admin.query('truncate public.transcripciones, public.consumo_transcripcion, public.consumo_ia, public.profesionales cascade');
    respuestaIa = JSON.stringify(INFORME);
    llamadasIa = 0;
    ctx = null;
  });

  async function levantarCon(proveedor, informeAutomatico = true) {
    ctx = await levantar(pool, { informeAutomatico }, ({ transcribe }) => registro(transcribe, proveedor));
    return ctx;
  }

  async function subirEIniciar(extra = {}) {
    const { id: profesionalId, cab } = await profesional(admin);
    const r = await fetch(`${ctx.base}/transcripciones`, {
      method: 'POST',
      headers: cab,
      body: JSON.stringify({ content_type: 'audio/ogg', tamano_bytes: 1000, ...extra }),
    });
    const datos = await r.json();
    ctx.s3.poner(datos.subida.campos.key, AUDIOS['audio/ogg'], 'audio/ogg');
    const ri = await fetch(`${ctx.base}/transcripciones/${datos.id}/iniciar`, { method: 'POST', headers: cab });
    assert.equal(ri.status, 202);
    return { id: datos.id, cab, profesionalId };
  }

  const detalle = async (id, cab) => {
    usarPool(pool);
    return (await fetch(`${ctx.base}/transcripciones/${id}`, { headers: cab })).json();
  };
  const estadoInforme = async (id) =>
    (await admin.query('select informe_estado, informe_intentos, informe from public.transcripciones where id=$1', [id])).rows[0];

  test('Groq: al terminar el audio, el worker arma el informe y la API lo devuelve', async () => {
    await levantarCon('groq');
    const { id, cab } = await subirEIniciar();
    assert.equal((await estadoInforme(id)).informe_estado, 'pendiente');

    usarPool(worker);
    assert.equal(await procesarUno({ provs: registro(ctx.transcribe, 'groq') }), 'completada');
    let d = await detalle(id, cab);
    assert.equal(d.estado, 'completada');
    assert.equal(d.informe_estado, 'pendiente');
    assert.equal(d.informe, null);

    usarPool(worker);
    assert.equal(await procesarInformeUno(opcionesInforme()), 'listo');
    assert.equal(await procesarInformeUno(opcionesInforme()), 'vacio');
    d = await detalle(id, cab);
    assert.equal(d.informe_estado, 'listo');
    assert.equal(d.texto, DICTADO);
    assert.deepEqual(d.informe.diagnosticos, INFORME.diagnosticos);
    assert.equal(d.informe.palabras_dudosas[0].riesgo, 'alto');

    const { rows } = await admin.query('select llamadas, tokens_entrada, tokens_salida from public.consumo_ia');
    assert.deepEqual(rows, [{ llamadas: 1, tokens_entrada: '100', tokens_salida: '50' }]);
  });

  test('Amazon Transcribe: la fila que completa la Lambda también recibe su informe', async () => {
    await levantarCon('aws');
    const { id, cab } = await subirEIniciar();
    const job = ctx.transcribe.trabajos[0];
    assert.ok(job);
    const s3 = new S3Falso();
    const fila = (await admin.query('select clave_resultado from public.transcripciones where id=$1', [id])).rows[0];
    s3.poner(fila.clave_resultado, JSON.stringify({ results: { transcripts: [{ transcript: DICTADO }], items: [{ start_time: '0.1', end_time: '30' }] } }), 'application/json');
    const ev = JSON.stringify({ source: 'aws.transcribe', detail: { TranscriptionJobName: `dictasalud-${id}`, TranscriptionJobStatus: 'COMPLETED' } });
    await procesarMensaje(ev, { db: lambda, s3, bucket: BUCKET });
    assert.equal((await detalle(id, cab)).estado, 'completada');

    usarPool(worker);
    assert.equal(await procesarInformeUno(opcionesInforme()), 'listo');
    assert.equal((await detalle(id, cab)).informe_estado, 'listo');
  });

  test('429 se reintenta con espera y, tras 3 intentos, queda fallido; el texto sigue disponible', async () => {
    await levantarCon('groq');
    const { id, cab } = await subirEIniciar();
    usarPool(worker);
    await procesarUno({ provs: registro(ctx.transcribe, 'groq') });

    respuestaIa = new ErrorProveedor('groq_http_429', { reintentable: true, esperaSeg: 30 });
    assert.equal(await procesarInformeUno(opcionesInforme()), 'reintento');
    assert.equal(await procesarInformeUno(opcionesInforme()), 'vacio'); // espera 30 s
    for (let i = 0; i < 2; i++) {
      await admin.query('update public.transcripciones set informe_reintentar_en = now() - interval \'1 second\' where id=$1', [id]);
      const r = await procesarInformeUno(opcionesInforme());
      assert.equal(r, i === 0 ? 'reintento' : 'fallido');
    }
    const f = await estadoInforme(id);
    assert.equal(f.informe_estado, 'fallido');
    assert.equal(f.informe_intentos, 3);
    const d = await detalle(id, cab);
    assert.equal(d.informe_estado, 'fallido');
    assert.equal(d.texto, DICTADO);
    // Se contó una sola vez en la cuota, aunque hubo 3 intentos.
    assert.equal((await admin.query('select llamadas from public.consumo_ia')).rows[0].llamadas, 1);
  });

  test('respuesta inválida del modelo → fallido sin reintentar', async () => {
    await levantarCon('groq');
    const { id } = await subirEIniciar();
    usarPool(worker);
    await procesarUno({ provs: registro(ctx.transcribe, 'groq') });
    respuestaIa = 'no es json';
    assert.equal(await procesarInformeUno(opcionesInforme()), 'fallido');
    assert.equal(llamadasIa, 2); // estructurarInforme hace 1 reintento interno
    assert.equal((await estadoInforme(id)).informe_estado, 'fallido');
  });

  test('cuota diaria agotada → omitido, sin llamar al modelo', async () => {
    await levantarCon('groq');
    const { id, profesionalId } = await subirEIniciar();
    usarPool(worker);
    await procesarUno({ provs: registro(ctx.transcribe, 'groq') });
    await admin.query(
      `insert into public.consumo_ia (profesional_id, dia, llamadas) values ($1, (now() at time zone 'America/Santiago')::date, 2)`,
      [profesionalId],
    );
    assert.equal(await procesarInformeUno(opcionesInforme({ cuotaDiaria: 2 })), 'omitido');
    assert.equal(llamadasIa, 0);
    assert.equal((await estadoInforme(id)).informe_estado, 'omitido');
  });

  test('texto muy corto → omitido', async () => {
    await levantarCon('groq');
    const { id } = await subirEIniciar();
    await admin.query(
      `update public.transcripciones set estado='completada', texto='Hola.', finalizado_en=now() where id=$1`,
      [id],
    );
    usarPool(worker);
    assert.equal(await procesarInformeUno(opcionesInforme()), 'omitido');
    assert.equal(llamadasIa, 0);
  });

  test('con el informe automático apagado no se marca nada y la API no devuelve informe', async () => {
    await levantarCon('groq', false);
    const { id, cab } = await subirEIniciar();
    assert.equal((await estadoInforme(id)).informe_estado, null);
    usarPool(worker);
    await procesarUno({ provs: registro(ctx.transcribe, 'groq') });
    assert.equal(await procesarInformeUno(opcionesInforme()), 'vacio');
    const d = await detalle(id, cab);
    assert.equal(d.informe_estado, null);
    assert.equal(d.informe, null);
  });

  test('los audios de «Grabar consulta» (informe: false) no reciben informe automático', async () => {
    await levantarCon('groq');
    const { id, cab } = await subirEIniciar({ informe: false });
    assert.equal((await estadoInforme(id)).informe_estado, 'omitido');
    usarPool(worker);
    assert.equal(await procesarUno({ provs: registro(ctx.transcribe, 'groq') }), 'completada');
    assert.equal(await procesarInformeUno(opcionesInforme()), 'vacio');
    assert.equal(llamadasIa, 0);
    const d = await detalle(id, cab);
    assert.equal(d.texto, DICTADO);
    assert.equal(d.informe_estado, 'omitido');
  });

  test('el usuario de la API no puede escribir el informe', async () => {
    await levantarCon('groq');
    const { id } = await subirEIniciar();
    await assert.rejects(
      pool.query(`update public.transcripciones set informe = '{}'::jsonb where id = $1`, [id]),
      /permission denied/,
    );
  });
});
