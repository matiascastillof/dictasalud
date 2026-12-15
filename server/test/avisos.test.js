import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cruzoUmbralAviso, resumenUso } from '../src/minutos.js';
import { correoMinutosBajos } from '../src/avisos.js';

const min = (m) => m * 60;

test('avisa una sola vez, al bajar de 120 minutos', () => {
  // Plan de 5 horas (300 min): avisa al pasar de 125 a 115 minutos restantes.
  assert.equal(cruzoUmbralAviso(resumenUso('horas-5', min(175)), resumenUso('horas-5', min(185))), true);
  // Ya estaba bajo el umbral: no vuelve a avisar.
  assert.equal(cruzoUmbralAviso(resumenUso('horas-5', min(185)), resumenUso('horas-5', min(200))), false);
  // Justo en 120 también avisa.
  assert.equal(cruzoUmbralAviso(resumenUso('horas-15', min(700)), resumenUso('horas-15', min(780))), true);
  // Plan mensual: igual, sobre 1.800 minutos.
  assert.equal(cruzoUmbralAviso(resumenUso('mensual', min(1600)), resumenUso('mensual', min(1700))), true);
  assert.equal(cruzoUmbralAviso(resumenUso('mensual', 0), resumenUso('mensual', min(60))), false);
});

test('el correo dice cuántos minutos quedan y escapa el nombre', () => {
  const c = correoMinutosBajos({ nombre: '<b>Ana</b>', resumen: resumenUso('horas-5', min(185)) });
  assert.match(c.asunto, /115 minutos/);
  assert.match(c.texto, /plan de 5 horas/);
  assert.ok(c.html.includes('&lt;b&gt;Ana&lt;/b&gt;'));
  assert.match(correoMinutosBajos({ nombre: 'Ana', resumen: resumenUso('mensual', min(1700)) }).texto, /primer día de cada mes/);
});
