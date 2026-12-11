import { test } from 'node:test';
import assert from 'node:assert/strict';
import { limpiarRut, rutValido } from '../src/rut.js';

test('limpia el RUT', () => {
  assert.equal(limpiarRut('12.345.678-5'), '123456785');
  assert.equal(limpiarRut('9.876.543-k'), '9876543K');
  assert.equal(limpiarRut(undefined), '');
});

test('valida el dígito verificador', () => {
  assert.ok(rutValido('123456785'));
  assert.ok(rutValido('111111111'));
  assert.ok(!rutValido('123456784'));
  assert.ok(!rutValido('12K'));
});
