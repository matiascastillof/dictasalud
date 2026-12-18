import './entorno.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { transaccion, usarPool } from '../src/db.js';

/** Conexión falsa: después de 'perder' la conexión, toda consulta falla como en pg. */
class ClienteFalso extends EventEmitter {
  constructor() {
    super();
    this.consultas = [];
    this.perdida = false;
    this.liberadoCon = 'sin_liberar';
  }
  async query(sql) {
    if (this.perdida) throw new Error('Client has encountered a connection error and is not queryable');
    this.consultas.push(sql);
    return { rows: [] };
  }
  release(err) {
    this.liberadoCon = err;
  }
}

test('un corte de la base durante una transacción no tumba el proceso', async () => {
  const cliente = new ClienteFalso();
  usarPool({ connect: async () => cliente });
  const corte = Object.assign(new Error('terminating connection due to idle-in-transaction timeout'), { code: '25P03' });

  await assert.rejects(
    transaccion(async (c) => {
      await c.query('select 1');
      // Lo que hizo PostgreSQL en la prueba de carga: corta la conexión mientras se espera a AWS.
      // Sin manejador, EventEmitter lanza el error y Node termina el proceso.
      cliente.perdida = true;
      cliente.emit('error', corte);
      await c.query('update …');
    }),
    /not queryable/,
  );
  assert.equal(cliente.liberadoCon, corte); // la conexión se descarta, no vuelve al pool
  assert.equal(cliente.listenerCount('error'), 0);
  assert.ok(!cliente.consultas.includes('rollback'));
});

test('una transacción normal hace commit y devuelve la conexión al pool', async () => {
  const cliente = new ClienteFalso();
  usarPool({ connect: async () => cliente });
  assert.equal(await transaccion(async (c) => (await c.query('select 1'), 'ok')), 'ok');
  assert.deepEqual(cliente.consultas, ['begin', 'select 1', 'commit']);
  assert.equal(cliente.liberadoCon, undefined);
  assert.equal(cliente.listenerCount('error'), 0);
});

test('un error de la aplicación hace rollback', async () => {
  const cliente = new ClienteFalso();
  usarPool({ connect: async () => cliente });
  await assert.rejects(transaccion(async () => { throw new Error('regla'); }), /regla/);
  assert.deepEqual(cliente.consultas, ['begin', 'rollback']);
  assert.equal(cliente.liberadoCon, undefined);
});
