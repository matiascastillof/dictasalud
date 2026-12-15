import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claveLugar, esquemaLugar } from '../src/lugar.js';

const centro = {
  tipo: 'centro',
  region: 'Biobío',
  centro: { id: '118100', nombre: 'Clínica Andes Salud Concepción', comuna: 'Hualpén', tipo: 'Clínica', categoria: 'privado', sistema: 'privado' },
};

test('acepta un centro y una consulta particular', () => {
  assert.deepEqual(esquemaLugar.parse(centro), centro);
  assert.equal(esquemaLugar.parse({ tipo: 'particular', region: 'Biobío', nombre: '  Consulta Pérez ' }).nombre, 'Consulta Pérez');
});

test('rechaza lugares mal formados', () => {
  assert.throws(() => esquemaLugar.parse({ tipo: 'particular', region: 'Biobío', nombre: '' }));
  assert.throws(() => esquemaLugar.parse({ ...centro, centro: { ...centro.centro, categoria: 'x' } }));
  assert.throws(() => esquemaLugar.parse(undefined));
});

test('la clave identifica el mismo lugar aunque cambien tildes o espacios', () => {
  assert.equal(claveLugar(centro), 'centro:118100');
  assert.equal(
    claveLugar({ tipo: 'particular', region: 'X', nombre: 'Consulta  Pérez' }),
    claveLugar({ tipo: 'particular', region: 'X', nombre: 'consulta perez' }),
  );
});
