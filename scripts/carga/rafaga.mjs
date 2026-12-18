// Ráfaga de inicios de sesión en Cognito a una tasa fija (inicios/s). Cada inicio = 2 operaciones.
// Uso: node rafaga.mjs --usuarios archivo --clave archivo --tasa 25 --total 500 [--desde 0]
import fs from 'node:fs';
import { iniciarSesion } from './srp.mjs';
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const emails = fs.readFileSync(arg('usuarios'), 'utf8').split('\n').filter(Boolean);
const clave = fs.readFileSync(arg('clave'), 'utf8').trim();
const TASA = Number(arg('tasa')), TOTAL = Number(arg('total')), DESDE = Number(arg('desde', 0));
const res = [];
const t0 = Date.now();
await Promise.all(Array.from({ length: TOTAL }, (_, k) => new Promise((ok) => setTimeout(async () => {
  const s = performance.now();
  try { await iniciarSesion({ userPoolId: 'us-east-2_vyf7s67OU', clientId: '4aq6474ds96rl9ls45q1fsqg88', email: emails[(DESDE + k) % emails.length], password: clave }); res.push({ ok: true, ms: performance.now() - s }); }
  catch (e) { res.push({ ok: false, ms: performance.now() - s, tipo: e.tipo ?? e.message.slice(0, 60) }); }
  ok();
}, (1000 * k) / TASA))));
const ms = res.filter((r) => r.ok).map((r) => r.ms).sort((a, b) => a - b);
const p = (q) => Math.round(ms[Math.min(ms.length - 1, Math.floor(q * ms.length))] ?? 0);
const errores = {}; for (const r of res) if (!r.ok) errores[r.tipo] = (errores[r.tipo] ?? 0) + 1;
console.log(JSON.stringify({ tasa: TASA, total: TOTAL, seg: (Date.now() - t0) / 1000, ok: ms.length, p50: p(0.5), p95: p(0.95), p99: p(0.99), errores }));
