import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { ErrorHttp } from '../errores.js';
import { limpiarRut, rutValido } from '../rut.js';

export const PROFESIONES = ['medico', 'odontologo', 'enfermero', 'tens'];
// Mismos id que src/data/planes.ts de la web.
export const PLANES = ['horas-5', 'horas-15', 'mensual'];

const SOLO_NOMBRE = /^[\p{L}' -]+$/u;
const nombre = (campo) =>
  z
    .string({ required_error: `Ingresa tu ${campo}.` })
    .trim()
    .min(2, `Tu ${campo} debe tener al menos 2 letras.`)
    .max(100, `Tu ${campo} es demasiado largo.`)
    .regex(SOLO_NOMBRE, `Tu ${campo} solo puede contener letras.`);

const rut = z
  .string({ required_error: 'Ingresa tu RUT.' })
  .transform(limpiarRut)
  .refine(rutValido, 'El RUT no es válido. Revisa el dígito verificador.');

const texto = (mensaje, max) => z.string({ required_error: mensaje }).trim().min(1, mensaje).max(max);

const esquemaFicha = z.object({
  nombre: nombre('nombre'),
  apellidos: nombre('apellido'),
  rut,
  profesion: z.enum(PROFESIONES, { errorMap: () => ({ message: 'Selecciona una profesión válida.' }) }),
  especialidad: texto('Selecciona un área.', 120),
  region: texto('Selecciona una región.', 80),
  comuna: texto('Selecciona una comuna.', 80),
  plan: z.enum(PLANES, { errorMap: () => ({ message: 'Selecciona un plan válido.' }) }).optional(),
});

const COLUMNAS = 'id, nombre, apellidos, rut, correo, profesion, especialidad, region, comuna, plan, verificado, creado_en';

/** Rutas públicas (sin sesión). */
export function rutasPublicasPerfil() {
  const r = Router();

  // Permite avisar antes de crear la cuenta si el RUT ya está registrado. No revela de quién es.
  r.get('/rut-disponible', async (req, res) => {
    const valor = limpiarRut(req.query.rut);
    if (!rutValido(valor)) throw new ErrorHttp(400, 'El RUT no es válido.', 'datos_invalidos');
    const { rowCount } = await query('select 1 from public.profesionales where rut = $1', [valor]);
    res.json({ disponible: rowCount === 0 });
  });

  return r;
}

/** Rutas de la ficha del profesional con sesión. */
export function rutasPerfil() {
  const r = Router();

  r.get('/perfil', async (req, res) => {
    const { rows } = await query(`select ${COLUMNAS} from public.profesionales where id = $1`, [req.usuario.id]);
    if (!rows[0]) throw new ErrorHttp(404, 'Todavía no completas tu ficha.', 'sin_perfil');
    res.json(rows[0]);
  });

  r.post('/perfil', async (req, res) => {
    const f = esquemaFicha.parse(req.body ?? {});
    try {
      const { rows } = await query(
        `insert into public.profesionales (id, nombre, apellidos, rut, correo, profesion, especialidad, region, comuna, plan)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         returning ${COLUMNAS}`,
        [req.usuario.id, f.nombre, f.apellidos, f.rut, req.usuario.email, f.profesion, f.especialidad, f.region, f.comuna, f.plan ?? null],
      );
      res.status(201).json(rows[0]);
    } catch (err) {
      // 23505 = valor repetido en una columna única
      if (err.code === '23505') {
        if (err.constraint === 'profesionales_pkey') throw new ErrorHttp(409, 'Tu cuenta ya tiene una ficha.', 'perfil_existente');
        if (err.constraint === 'profesionales_rut_key') throw new ErrorHttp(409, 'Ya existe una cuenta registrada con este RUT.', 'rut_duplicado');
        if (err.constraint === 'profesionales_correo_idx') throw new ErrorHttp(409, 'Ya existe una ficha con este correo.', 'correo_duplicado');
      }
      throw err;
    }
  });

  return r;
}
