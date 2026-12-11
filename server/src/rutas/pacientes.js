import { Router } from 'express';
import { z } from 'zod';
import { query, transaccion } from '../db.js';
import { ErrorHttp } from '../errores.js';
import { limpiarRut } from '../rut.js';

// RUT del paciente: no se exige dígito verificador correcto (puede venir de documentos antiguos),
// solo el formato, igual que la restricción de la tabla.
const rutPaciente = z
  .string({ required_error: 'Falta el RUT del paciente.' })
  .transform(limpiarRut)
  .refine((v) => /^[0-9]{7,8}[0-9K]$/.test(v), 'El RUT del paciente no es válido.');

const textoLibre = (max) => z.string().max(max, 'El texto es demasiado largo.').default('');

const esquemaInforme = z.object({
  paciente: z.object({
    rut: rutPaciente,
    nombre: z.string().trim().min(1, 'Falta el nombre del paciente.').max(200),
    nacimiento: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'La fecha de nacimiento no es válida.')
      .nullable()
      .optional()
      .transform((v) => v || null),
    sexo: textoLibre(40),
    alergias: textoLibre(2_000),
  }),
  informe: z.object({
    folio: z.string().trim().min(1, 'Falta el folio del informe.').max(60),
    motivo: textoLibre(5_000),
    desarrollo: textoLibre(100_000),
    // Escalas clínicas ya calculadas: [{ titulo, filas, total, interpretacion }]
    escalas: z.array(z.unknown()).max(100).default([]),
    diagnostico: textoLibre(20_000),
    indicaciones: textoLibre(50_000),
    lugar: textoLibre(300),
  }),
});

/** Pacientes e informes del profesional con sesión. Cada uno solo ve los suyos. */
export function rutasPacientes() {
  const r = Router();

  // Busca un paciente por RUT, con sus informes (más reciente primero).
  r.get('/pacientes/:rut', async (req, res) => {
    const rut = rutPaciente.parse(req.params.rut);
    const { rows } = await query(
      `select p.id, p.rut, p.nombre, p.nacimiento, p.sexo, p.alergias,
              coalesce(
                (select json_agg(json_build_object(
                          'id', i.id, 'folio', i.folio, 'motivo', i.motivo, 'desarrollo', i.desarrollo,
                          'escalas', i.escalas, 'diagnostico', i.diagnostico, 'indicaciones', i.indicaciones,
                          'lugar', i.lugar, 'creado_en', i.creado_en
                        ) order by i.creado_en desc, i.id desc)
                 from public.informes i
                 where i.paciente_id = p.id and i.profesional_id = p.profesional_id),
                '[]'::json
              ) as informes
       from public.pacientes p
       where p.profesional_id = $1 and p.rut = $2`,
      [req.usuario.id, rut],
    );
    if (!rows[0]) throw new ErrorHttp(404, 'Paciente no encontrado.', 'sin_paciente');
    res.json(rows[0]);
  });

  // Guarda (o actualiza, si se vuelve a descargar) el informe y los datos del paciente.
  // Si el paciente ya tenía 2 informes, la base borra el más antiguo.
  r.post('/informes', async (req, res) => {
    const { paciente: p, informe: i } = esquemaInforme.parse(req.body ?? {});
    const profesional = req.usuario.id;
    try {
      await transaccion(async (db) => {
        const { rows } = await db.query(
          `insert into public.pacientes (profesional_id, rut, nombre, nacimiento, sexo, alergias)
           values ($1, $2, $3, $4, $5, $6)
           on conflict (profesional_id, rut) do update
             set nombre = excluded.nombre, nacimiento = excluded.nacimiento,
                 sexo = excluded.sexo, alergias = excluded.alergias
           returning id`,
          [profesional, p.rut, p.nombre, p.nacimiento, p.sexo, p.alergias],
        );
        await db.query(
          `insert into public.informes
             (profesional_id, paciente_id, folio, motivo, desarrollo, escalas, diagnostico, indicaciones, lugar)
           values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9)
           on conflict (profesional_id, folio) do update
             set paciente_id = excluded.paciente_id, motivo = excluded.motivo, desarrollo = excluded.desarrollo,
                 escalas = excluded.escalas, diagnostico = excluded.diagnostico,
                 indicaciones = excluded.indicaciones, lugar = excluded.lugar`,
          [profesional, rows[0].id, i.folio, i.motivo, i.desarrollo, JSON.stringify(i.escalas), i.diagnostico, i.indicaciones, i.lugar],
        );
      });
    } catch (err) {
      // 23503 = el profesional todavía no tiene ficha
      if (err.code === '23503') throw new ErrorHttp(409, 'Completa tu ficha antes de guardar informes.', 'sin_perfil');
      throw err;
    }
    res.status(204).end();
  });

  return r;
}
