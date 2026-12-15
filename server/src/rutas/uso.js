import { Router } from 'express';
import { z } from 'zod';
import { query, transaccion } from '../db.js';
import { ErrorHttp } from '../errores.js';
import { MAX_SEGUNDOS_TRANSCRIPCION, cruzoUmbralAviso, periodoDe, resumenUso, segundosACobrar } from '../minutos.js';
import { correoMinutosBajos } from '../avisos.js';

const esquemaUso = z.object({
  segundos: z
    .number({ required_error: 'Falta la duración.' })
    .int('La duración debe ser un número entero de segundos.')
    .min(1, 'La grabación no tiene duración.')
    .max(MAX_SEGUNDOS_TRANSCRIPCION, 'La grabación es demasiado larga.'),
});

// El mes se cuenta con la hora de Chile.
const DESDE = {
  total: `'-infinity'::timestamptz`,
  mes: `date_trunc('month', now() at time zone 'America/Santiago') at time zone 'America/Santiago'`,
};

async function leerResumen(db, profesional, bloquear = false) {
  const { rows } = await db.query(
    `select plan from public.profesionales where id = $1${bloquear ? ' for update' : ''}`,
    [profesional],
  );
  if (!rows[0]) throw new ErrorHttp(409, 'Completa tu ficha antes de transcribir.', 'sin_perfil');
  const plan = rows[0].plan;
  const { rows: suma } = await db.query(
    `select coalesce(sum(segundos), 0)::int as usados from public.uso_transcripcion
     where profesional_id = $1 and creado_en >= ${DESDE[periodoDe(plan)]}`,
    [profesional],
  );
  return resumenUso(plan, suma[0].usados);
}

/** Envía el aviso de minutos bajos. Si falla, solo se registra: la transcripción ya se guardó. */
async function avisarMinutosBajos(enviarCorreo, profesional, resumen) {
  try {
    const { rows } = await query('select nombre, correo from public.profesionales where id = $1', [profesional]);
    if (!rows[0]?.correo) return;
    await enviarCorreo({ para: rows[0].correo, ...correoMinutosBajos({ nombre: rows[0].nombre, resumen }) });
  } catch (err) {
    console.error('No se pudo enviar el aviso de minutos bajos:', err);
  }
}

/**
 * Minutos de transcripción del profesional con sesión.
 * enviarCorreo (opcional): se usa para avisar cuando quedan 120 minutos o menos.
 */
export function rutasUso({ enviarCorreo } = {}) {
  const r = Router();

  r.get('/uso', async (req, res) => {
    res.json(await leerResumen({ query }, req.usuario.id));
  });

  // Descuenta la duración de una transcripción. Responde el resumen actualizado.
  r.post('/uso', async (req, res) => {
    const { segundos } = esquemaUso.parse(req.body ?? {});
    let antes;
    const resumen = await transaccion(async (db) => {
      // Bloquea la ficha para que dos transcripciones simultáneas no pasen el límite.
      const actual = await leerResumen(db, req.usuario.id, true);
      antes = actual;
      const cobrar = segundosACobrar(actual, segundos);
      if (cobrar <= 0) throw new ErrorHttp(402, 'Se acabaron los minutos de tu plan.', 'sin_minutos');
      await db.query('insert into public.uso_transcripcion (profesional_id, segundos) values ($1, $2)', [
        req.usuario.id,
        cobrar,
      ]);
      return leerResumen(db, req.usuario.id);
    });
    res.status(201).json(resumen);
    if (enviarCorreo && cruzoUmbralAviso(antes, resumen)) {
      void avisarMinutosBajos(enviarCorreo, req.usuario.id, resumen);
    }
  });

  return r;
}
