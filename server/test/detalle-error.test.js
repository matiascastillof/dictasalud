import './entorno.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detalleSeguro } from '../src/tareas/transcriptor.js';

test('detalleSeguro: de PostgreSQL solo el código, nunca el mensaje (puede citar el texto)', () => {
  const d = detalleSeguro(Object.assign(new Error('el valor "paciente con disnea" viola la restricción'), { code: '23514' }));
  assert.equal(d.codigo_error, '23514');
  assert.equal(d.mensaje, undefined);
  assert.ok(!JSON.stringify(d).includes('disnea'));
});

test('detalleSeguro: errores de AWS y de código llevan tipo, código y mensaje corto', () => {
  const aws = detalleSeguro(Object.assign(new Error('Access Denied'), { name: 'AccessDenied', $metadata: { httpStatusCode: 403 } }));
  assert.deepEqual([aws.tipo, aws.codigo_error, aws.mensaje], ['AccessDenied', 403, 'Access Denied']);
  const js = detalleSeguro(new TypeError('x is not a function'));
  assert.equal(js.tipo, 'TypeError');
  assert.match(js.lugar, /detalle-error\.test\.js|test\//);
});
