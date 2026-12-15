import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planEfectivo, resumenUso, segundosACobrar } from '../src/minutos.js';

test('sin plan guardado se usa el de 5 horas', () => {
  assert.equal(planEfectivo(null), 'horas-5');
  assert.equal(planEfectivo('otro'), 'horas-5');
  assert.equal(planEfectivo('mensual'), 'mensual');
});

test('calcula los minutos restantes de un paquete', () => {
  const r = resumenUso('horas-5', 300);
  assert.equal(r.segundosIncluidos, 18000);
  assert.equal(r.segundosRestantes, 17700);
  assert.equal(r.periodo, 'total');
  assert.equal(resumenUso('horas-5', 20000).segundosRestantes, 0);
});

test('el plan mensual no tiene límite y se cuenta por mes', () => {
  const r = resumenUso('mensual', 999999);
  assert.equal(r.segundosRestantes, null);
  assert.equal(r.periodo, 'mes');
});

test('nunca cobra más de lo que queda', () => {
  assert.equal(segundosACobrar(resumenUso('horas-5', 17900), 300), 100);
  assert.equal(segundosACobrar(resumenUso('horas-5', 18000), 300), 0);
  assert.equal(segundosACobrar(resumenUso('mensual', 0), 300), 300);
});
