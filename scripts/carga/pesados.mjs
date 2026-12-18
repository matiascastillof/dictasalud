// Subidas pesadas: simula audios de distinta duración (por tamaño) por el flujo real.
// El contenido son ceros (no es audio), así /iniciar responde 422 y Transcribe no se llama.
// Uso: node pesados.mjs --usuario correo --clave archivo --mb 6.7,29,115 [--paralelo 1] [--kbps 0] [--retraso 0]
//  --kbps N: limita la velocidad de subida (simula conexión lenta). --retraso S: espera S s antes de subir.
import fs from 'node:fs';
import { Readable } from 'node:stream';
import { iniciarSesion } from './srp.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const BASE = 'https://dictasalud.com/api';
const correos = arg('usuario').split(',');
const clave = fs.readFileSync(arg('clave'), 'utf8').trim();
const tamanos = arg('mb').split(',').map(Number);
const PAR = Number(arg('paralelo', 1));
const KBPS = Number(arg('kbps', 0));
const RETRASO = Number(arg('retraso', 0)) * 1000;
const tipo = arg('tipo', 'audio/mpeg');

const tokens = await Promise.all(correos.map((email) => iniciarSesion({ userPoolId: 'us-east-2_vyf7s67OU', clientId: '4aq6474ds96rl9ls45q1fsqg88', email, password: clave })));
const api = async (tok, metodo, ruta, body) => {
  const r = await fetch(BASE + ruta, { method: metodo, headers: { Authorization: 'Bearer ' + tok, ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch {}
  return { status: r.status, j };
};

function cuerpoMultipart(campos, bytes) {
  const lim = '----carga' + Math.random().toString(16).slice(2);
  let cab = '';
  for (const [k, v] of Object.entries(campos)) cab += `--${lim}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`;
  cab += `--${lim}\r\nContent-Disposition: form-data; name="file"; filename="a.mp3"\r\nContent-Type: ${tipo}\r\n\r\n`;
  const pie = `\r\n--${lim}--\r\n`;
  const total = Buffer.byteLength(cab) + bytes + Buffer.byteLength(pie);
  const trozo = Buffer.alloc(64 * 1024);
  async function* gen() {
    yield Buffer.from(cab);
    let enviados = 0; const t0 = Date.now();
    while (enviados < bytes) {
      const n = Math.min(trozo.length, bytes - enviados);
      yield n === trozo.length ? trozo : trozo.subarray(0, n);
      enviados += n;
      if (KBPS) { const debe = (enviados * 8) / (KBPS * 1000) * 1000 - (Date.now() - t0); if (debe > 0) await new Promise((r) => setTimeout(r, debe)); }
    }
    yield Buffer.from(pie);
  }
  return { tipo: `multipart/form-data; boundary=${lim}`, total, cuerpo: Readable.from(gen()) };
}

async function una(mb, k) {
  const tok = tokens[k % tokens.length];
  const bytes = Math.round(mb * 1024 * 1024);
  const c = await api(tok, 'POST', '/transcripciones', { content_type: tipo, tamano_bytes: bytes });
  if (c.status !== 201) return { mb, crear: c.status, codigo: c.j?.codigo };
  if (RETRASO) await new Promise((r) => setTimeout(r, RETRASO));
  const m = cuerpoMultipart(c.j.subida.campos, bytes);
  const t0 = performance.now();
  let s3;
  try {
    const r = await fetch(c.j.subida.url, { method: 'POST', headers: { 'Content-Type': m.tipo, 'Content-Length': String(m.total) }, body: m.cuerpo, duplex: 'half' });
    const txt = await r.text();
    s3 = { status: r.status, error: r.status >= 300 ? (txt.match(/<Code>(.*?)<\/Code>/)?.[1] ?? txt.slice(0, 80)) : undefined };
  } catch (e) { s3 = { status: 0, error: e.cause?.code ?? e.message }; }
  const seg = (performance.now() - t0) / 1000;
  const ini = await api(tok, 'POST', `/transcripciones/${c.j.id}/iniciar`);
  if (ini.status === 202) { console.error('¡/iniciar respondió 202!'); process.exitCode = 2; }
  const b = await api(tok, 'DELETE', `/transcripciones/${c.j.id}`);
  return { mb, crear: 201, s3: s3.status, s3_error: s3.error, seg: +seg.toFixed(1), mbps: +((bytes * 8) / 1e6 / seg).toFixed(1), iniciar: ini.status, iniciar_codigo: ini.j?.codigo, borrar: b.status };
}

const cola = tamanos.map((mb, i) => [mb, i]);
await Promise.all(Array.from({ length: PAR }, async () => {
  while (cola.length) { const [mb, i] = cola.shift(); console.log(JSON.stringify(await una(mb, i))); }
}));
