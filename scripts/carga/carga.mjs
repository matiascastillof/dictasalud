// Prueba de carga por escalones contra https://dictasalud.com/api.
// Cada usuario virtual = un profesional de prueba de Cognito. No llama a Transcribe:
// sube un archivo que no es audio y /iniciar debe responder 422 audio_invalido.
//
// Uso: node carga.mjs --usuarios usuarios.txt --clave clave.txt --escalones 10,50,100 --dur 180 --salida dir
import fs from 'node:fs';
import path from 'node:path';
import { iniciarSesion } from './srp.mjs';

const arg = (n, d) => {
  const i = process.argv.indexOf('--' + n);
  return i > 0 ? process.argv[i + 1] : d;
};
const BASE = arg('base', 'https://dictasalud.com/api');
const POOL = 'us-east-2_vyf7s67OU';
const CLIENTE = '4aq6474ds96rl9ls45q1fsqg88';
const emails = fs.readFileSync(arg('usuarios'), 'utf8').split('\n').map((s) => s.trim()).filter(Boolean);
const clave = fs.readFileSync(arg('clave'), 'utf8').trim();
const escalones = arg('escalones', '10,50,100,250,500,1000').split(',').map(Number);
const DUR = Number(arg('dur', 180)) * 1000;
let PAUSA = Number(arg('pausa', 30)) * 1000;
const PAUSAS = arg('pausas') ? arg('pausas').split(',').map((s) => Number(s) * 1000) : null;
const RAMPA = Number(arg('rampa', 60)) * 1000;
const SALIDA = arg('salida', '.');
const RUT_DESDE = Number(arg('rut-desde', 0));
const MAX_ERR = Number(arg('max-err', 0.05));
const MAX_P95 = Number(arg('max-p95', 3000));
fs.mkdirSync(SALIDA, { recursive: true });
const log = fs.createWriteStream(path.join(SALIDA, 'peticiones.jsonl'), { flags: 'a' });

const AUDIO_FALSO = new Uint8Array(1024); // ceros: no es MP3, así /iniciar no llama a Transcribe
const UA = 'dictasalud-prueba-carga/1.0';

function rutDe(i) {
  const cuerpo = String(99000000 + RUT_DESDE + i);
  let s = 0, f = 2;
  for (let j = cuerpo.length - 1; j >= 0; j--) { s += Number(cuerpo[j]) * f; f = f === 7 ? 2 : f + 1; }
  const r = 11 - (s % 11);
  return cuerpo + (r === 11 ? '0' : r === 10 ? 'K' : String(r));
}

let muestras = []; // del escalón actual
let detener = false;
let transcribeLlamado = false;
let escalonActual = 0;

function registrar(op, ms, status, ok, codigo) {
  const m = { t: Date.now(), e: escalonActual, op, ms: Math.round(ms), status, ok, codigo };
  muestras.push(m);
  log.write(JSON.stringify(m) + '\n');
}

async function medir(op, fn, esperado) {
  const t0 = performance.now();
  let status = 0, codigo, cuerpo;
  try {
    const res = await fn();
    status = res.status;
    const txt = await res.text();
    try { cuerpo = txt ? JSON.parse(txt) : null; } catch { cuerpo = null; }
    codigo = cuerpo?.codigo;
  } catch (err) {
    codigo = err.name === 'TimeoutError' ? 'timeout' : 'red:' + (err.cause?.code ?? err.name);
  }
  const ok = esperado.includes(status);
  registrar(op, performance.now() - t0, status, ok, ok ? undefined : codigo);
  return { status, cuerpo, ok };
}

const api = (token, metodo, ruta, body) => () =>
  fetch(BASE + ruta, {
    method: metodo,
    headers: { Authorization: 'Bearer ' + token, 'User-Agent': UA, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

async function usuarioVirtual(i, fin) {
  const email = emails[i];
  let token;
  const t0 = performance.now();
  try {
    token = await iniciarSesion({ userPoolId: POOL, clientId: CLIENTE, email, password: clave });
    registrar('login', performance.now() - t0, 200, true);
  } catch (err) {
    registrar('login', performance.now() - t0, err.status ?? 0, false, err.tipo ?? err.message.slice(0, 80));
    return;
  }
  // Ficha (la primera vez). 409 = ya existe.
  await medir('perfil_crear', api(token, 'POST', '/perfil', {
    nombre: 'Prueba', apellidos: 'Carga', rut: rutDe(i), profesion: 'medico',
    especialidad: 'Medicina general', region: 'Metropolitana', comuna: 'Santiago',
  }), [201, 409]);

  while (!detener && Date.now() < fin()) {
    await medir('perfil', api(token, 'GET', '/perfil'), [200]);
    const c = await medir('crear', api(token, 'POST', '/transcripciones', { content_type: 'audio/mpeg', tamano_bytes: AUDIO_FALSO.length }), [201]);
    if (c.ok) {
      const id = c.cuerpo.id;
      await medir('s3_subida', () => {
        const fd = new FormData();
        for (const [k, v] of Object.entries(c.cuerpo.subida.campos)) fd.append(k, v);
        fd.append('file', new Blob([AUDIO_FALSO], { type: 'audio/mpeg' }), 'a.mp3');
        return fetch(c.cuerpo.subida.url, { method: 'POST', body: fd, signal: AbortSignal.timeout(30_000) });
      }, [204]);
      const ini = await medir('iniciar', api(token, 'POST', `/transcripciones/${id}/iniciar`), [422]);
      if (ini.status === 202) { transcribeLlamado = true; detener = true; console.error('¡/iniciar respondió 202! Se detiene todo.'); }
      await medir('listar', api(token, 'GET', '/transcripciones?limite=20'), [200]);
      await medir('detalle', api(token, 'GET', `/transcripciones/${id}`), [200]);
      await medir('borrar', api(token, 'DELETE', `/transcripciones/${id}`), [204]);
    }
    await dormir(PAUSA * (0.7 + Math.random() * 0.6));
  }
}

function pct(arr, p) {
  if (!arr.length) return 0;
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
}

function resumen(ms, n, segs) {
  const porOp = {};
  for (const m of ms) (porOp[m.op] ??= []).push(m);
  const filas = Object.entries(porOp).map(([op, xs]) => ({
    op, n: xs.length, err: xs.filter((x) => !x.ok).length,
    p50: pct(xs.map((x) => x.ms), 50), p95: pct(xs.map((x) => x.ms), 95), p99: pct(xs.map((x) => x.ms), 99),
    codigos: [...new Set(xs.filter((x) => !x.ok).map((x) => `${x.status}:${x.codigo ?? ''}`))].slice(0, 5).join(' '),
  }));
  const apiMs = ms.filter((m) => !['login', 's3_subida'].includes(m.op));
  const total = { usuarios: n, peticiones: ms.length, rps: +(ms.length / segs).toFixed(1),
    err_pct: +((100 * ms.filter((x) => !x.ok).length) / Math.max(1, ms.length)).toFixed(2),
    api_p50: pct(apiMs.map((x) => x.ms), 50), api_p95: pct(apiMs.map((x) => x.ms), 95), api_p99: pct(apiMs.map((x) => x.ms), 99),
    s3_subidas: ms.filter((x) => x.op === 's3_subida').length };
  return { total, filas };
}

const resultados = [];
let lanzados = 0;
const vivos = [];
let finGlobal = Infinity;
for (const [ix, meta] of escalones.entries()) {
  if (detener) break;
  if (PAUSAS) PAUSA = PAUSAS[ix];
  if (meta > emails.length) { console.error(`Faltan usuarios: ${emails.length} < ${meta}`); break; }
  escalonActual = PAUSAS ? `${meta}/${PAUSA / 1000}s` : meta;
  muestras = [];
  const inicio = Date.now();
  const finEscalon = inicio + DUR;
  finGlobal = finEscalon;
  const nuevos = meta - lanzados;
  console.log(`\n== Escalón ${meta} usuarios (+${nuevos}), pausa ${PAUSA / 1000} s ${new Date().toISOString()}`);
  for (let j = 0; j < nuevos; j++) {
    const i = lanzados + j;
    vivos.push(dormir((RAMPA * j) / nuevos).then(() => usuarioVirtual(i, () => finGlobal)));
  }
  lanzados = meta;
  // Durante el escalón: progreso cada 30 s y corte de emergencia.
  while (Date.now() < finEscalon && !detener) {
    await dormir(Math.min(30_000, finEscalon - Date.now()));
    const ult = muestras.filter((m) => m.t > Date.now() - 30_000);
    const e = ult.filter((m) => !m.ok).length;
    console.log(`  ${new Date().toISOString().slice(11, 19)} últimas 30s: ${ult.length} pet, ${e} errores, p95 ${pct(ult.map((x) => x.ms), 95)} ms`);
    if (ult.length > 50 && e / ult.length > 0.3) { console.log('  Corte: más de 30% de errores.'); detener = true; }
  }
  const segs = (Date.now() - inicio) / 1000;
  const r = { escalon: meta, pausa_s: PAUSA / 1000, inicio: new Date(inicio).toISOString(), fin: new Date().toISOString(), ...resumen(muestras, meta, segs) };
  resultados.push(r);
  fs.writeFileSync(path.join(SALIDA, 'resumen.json'), JSON.stringify(resultados, null, 2));
  console.log(JSON.stringify(r.total));
  console.table(r.filas);
  if (r.total.err_pct > MAX_ERR * 100 || r.total.api_p95 > MAX_P95) {
    console.log(`Saturación en ${meta} usuarios (err ${r.total.err_pct}% / p95 ${r.total.api_p95} ms). Se detiene.`);
    break;
  }
}
detener = true;
finGlobal = 0;
console.log('Esperando que terminen los ciclos en curso…');
await Promise.race([Promise.allSettled(vivos), dormir(90_000)]);
log.end();
console.log(transcribeLlamado ? 'ATENCIÓN: hubo un 202 en /iniciar' : 'Transcribe no fue llamado (ningún 202).');
process.exit(0);
