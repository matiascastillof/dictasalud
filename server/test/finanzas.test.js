import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estimarFinanzas } from '../src/finanzas.js';
import { PRECIO_PLAN } from '../src/minutos.js';

const supuestos = { dolar: 1000, costoFijoUsd: 80, tarifaTranscribeUsdMin: 0.006, iva: 0.19, comision: 0.038 };

test('calcula ingresos netos, costos y resultado', () => {
  const f = estimarFinanzas({
    ventas: { mensual: 10, paquetes: { 'horas-5': 2, 'horas-15': 1 } },
    precios: PRECIO_PLAN,
    minutosTranscribe: 1000,
    supuestos,
  });
  assert.equal(f.bruto, 10 * 23990 + 2 * 4990 + 13990);
  assert.equal(f.costoTranscripcion, 6000); // 1000 min × 0,006 USD × 1000
  assert.equal(f.costoFijo, 80000);
  assert.equal(f.resultado, f.ingresoNeto - f.costos);
  assert.ok(f.ingresoNeto < f.bruto / 1.19);
});

test('sin ventas, el resultado es la pérdida por costos fijos', () => {
  const f = estimarFinanzas({ ventas: { mensual: 0, paquetes: {} }, precios: PRECIO_PLAN, minutosTranscribe: 0, supuestos });
  assert.equal(f.bruto, 0);
  assert.equal(f.resultado, -80000);
});
