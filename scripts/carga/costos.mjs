// Estimación en vivo del costo de la prueba (Cost Explorer tarda horas).
// Uso: node costos.mjs peticiones.jsonl vmstat.txt
import fs from 'node:fs';
const [, , archPet, archVm] = process.argv;
const pet = fs.readFileSync(archPet, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const n = (op, okOnly = false) => pet.filter((p) => p.op === op && (!okOnly || p.ok)).length;
const subidas = n('s3_subida');
const iniciar = n('iniciar');
const borrar = n('borrar');
const crear = n('crear', true);
const total = pet.length;

// Precios us-east-2
const s3Put = (subidas + borrar) * 0.005 / 1000; // POST de subida + DeleteObjects (conservador: tarifa PUT)
const s3Get = iniciar * 2 * 0.0004 / 1000; // HEAD + GET de 64 bytes
const kms = (subidas + iniciar) * 0.03 / 10000; // conservador; con bucket key es casi 0
const transf = (total * 2048) / 1e9 * 0.09; // ~2 KB por respuesta
const cw = 0.01; // consultas a CloudWatch

// EC2 t3.medium unlimited: cobra 0,05 USD por vCPU-hora sobre la línea base (20% por vCPU)
let ec2 = 0, cpuMax = 0, muestras = 0;
if (archVm && fs.existsSync(archVm)) {
  for (const l of fs.readFileSync(archVm, 'utf8').split('\n')) {
    const c = l.trim().split(/\s+/);
    if (c.length < 17 || !/^\d+$/.test(c[0])) continue;
    const idle = Number(c[14]);
    const uso = 100 - idle;
    cpuMax = Math.max(cpuMax, uso);
    muestras++;
    ec2 += Math.max(0, uso / 100 - 0.2) * 2 * (5 / 3600) * 0.05;
  }
}
const totalUsd = s3Put + s3Get + kms + transf + cw + ec2;
console.log(JSON.stringify({
  peticiones: total, transcripciones_creadas: crear, subidas_s3: subidas,
  usd: { s3_put: +s3Put.toFixed(4), s3_get: +s3Get.toFixed(5), kms: +kms.toFixed(5), transferencia: +transf.toFixed(5),
    cloudwatch: cw, ec2_cpu_extra: +ec2.toFixed(4), cognito: 0, transcribe: 0, total: +totalUsd.toFixed(3) },
  ec2_cpu_max_pct: cpuMax, minutos_vmstat: +(muestras * 5 / 60).toFixed(1),
}, null, 1));
