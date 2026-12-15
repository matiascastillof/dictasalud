import { Router } from 'express';
import { z } from 'zod';
import { query, transaccion } from '../db.js';
import { ErrorHttp } from '../errores.js';
import { claveLugar, esquemaLugar } from '../lugar.js';

/** Máximo de lugares guardados por profesional. */
export const MAX_LUGARES = 10;

const id = z.string().uuid('Lugar no válido.');

const listar = async (profesional) => {
  const { rows } = await query(
    `select id, datos as lugar, actual from public.lugares_trabajo
     where profesional_id = $1 order by creado_en`,
    [profesional],
  );
  return rows;
};

/** Marca un lugar como actual (y desmarca los demás) dentro de una transacción. */
async function marcarActual(cliente, profesional, idLugar) {
  await cliente.query('update public.lugares_trabajo set actual = false where profesional_id = $1 and actual', [profesional]);
  const { rowCount } = await cliente.query(
    'update public.lugares_trabajo set actual = true where profesional_id = $1 and id = $2',
    [profesional, idLugar],
  );
  if (!rowCount) throw new ErrorHttp(404, 'No encontramos ese lugar de trabajo.', 'sin_lugar');
}

/** Lugares de trabajo del profesional con sesión. Todas las respuestas devuelven la lista completa. */
export function rutasLugares() {
  const r = Router();

  r.get('/lugares', async (req, res) => {
    res.json(await listar(req.usuario.id));
  });

  // Agrega un lugar (o reutiliza el mismo si ya estaba) y lo deja como actual.
  r.post('/lugares', async (req, res) => {
    const validado = esquemaLugar.safeParse(req.body?.lugar);
    if (!validado.success) throw new ErrorHttp(400, 'El lugar de trabajo no es válido.', 'datos_invalidos');
    const lugar = validado.data;
    const profesional = req.usuario.id;
    const clave = claveLugar(lugar);
    await transaccion(async (c) => {
      const existente = await c.query(
        'select id from public.lugares_trabajo where profesional_id = $1 and clave = $2',
        [profesional, clave],
      );
      let idLugar = existente.rows[0]?.id;
      if (!idLugar) {
        const { rows } = await c.query('select count(*)::int as n from public.lugares_trabajo where profesional_id = $1', [
          profesional,
        ]);
        if (rows[0].n >= MAX_LUGARES) {
          throw new ErrorHttp(409, `Puedes guardar hasta ${MAX_LUGARES} lugares de trabajo. Quita uno para agregar otro.`, 'max_lugares');
        }
        const insertado = await c.query(
          'insert into public.lugares_trabajo (profesional_id, clave, datos) values ($1, $2, $3) returning id',
          [profesional, clave, lugar],
        );
        idLugar = insertado.rows[0].id;
      }
      await marcarActual(c, profesional, idLugar);
    });
    res.status(201).json(await listar(profesional));
  });

  r.put('/lugares/:id/actual', async (req, res) => {
    const idLugar = id.parse(req.params.id);
    await transaccion((c) => marcarActual(c, req.usuario.id, idLugar));
    res.json(await listar(req.usuario.id));
  });

  // Quita un lugar. Si era el actual, pasa a ser actual el agregado más recientemente.
  r.delete('/lugares/:id', async (req, res) => {
    const idLugar = id.parse(req.params.id);
    const profesional = req.usuario.id;
    await transaccion(async (c) => {
      const { rows } = await c.query(
        'delete from public.lugares_trabajo where profesional_id = $1 and id = $2 returning actual',
        [profesional, idLugar],
      );
      if (!rows[0]) throw new ErrorHttp(404, 'No encontramos ese lugar de trabajo.', 'sin_lugar');
      if (rows[0].actual) {
        await c.query(
          `update public.lugares_trabajo set actual = true
           where id = (select id from public.lugares_trabajo where profesional_id = $1 order by creado_en desc limit 1)`,
          [profesional],
        );
      }
    });
    res.json(await listar(profesional));
  });

  return r;
}
