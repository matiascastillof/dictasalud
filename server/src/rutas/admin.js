import { Router } from 'express';
import { query } from '../db.js';
import { ErrorHttp } from '../errores.js';
import { estimarFinanzas } from '../finanzas.js';
import { PRECIO_PLAN } from '../minutos.js';

// Fechas con la hora de Chile.
const HOY = `date_trunc('day', now() at time zone 'America/Santiago')`;
const INICIO_MES = `date_trunc('month', now() at time zone 'America/Santiago') at time zone 'America/Santiago'`;
const DIA_LOCAL = (col) => `(${col} at time zone 'America/Santiago')::date`;

/** Minutos en que se considera "conectado" a quien tuvo actividad. */
export const MINUTOS_CONECTADO = 5;

/** Solo deja pasar a la cuenta de administración, con su correo verificado. */
export function exigirAdmin(correoAdmin) {
  return (req, _res, next) => {
    if (req.usuario?.email !== correoAdmin || !req.usuario?.verificado) {
      return next(new ErrorHttp(403, 'No tienes acceso a esta sección.', 'sin_permiso'));
    }
    next();
  };
}

/** Rutas del panel de administración (montar detrás de exigirSesion). */
export function rutasAdmin({ correoAdmin, finanzas }) {
  const r = Router();
  r.use('/admin', exigirAdmin(correoAdmin));

  r.get('/admin/soy', (_req, res) => res.json({ admin: true }));

  r.get('/admin/resumen', async (_req, res) => {
    const [usuarios, planes, profesiones, regiones, registrosDia, minutosDia, minutosMes, archivos, lista] =
      await Promise.all([
        query(`select
            count(*)::int as registrados,
            count(*) filter (where creado_en >= ${INICIO_MES})::int as nuevos_mes,
            count(*) filter (where ${DIA_LOCAL('creado_en')} = ${HOY}::date)::int as nuevos_hoy,
            count(*) filter (where ultima_actividad > now() - interval '${MINUTOS_CONECTADO} minutes')::int as conectados,
            count(*) filter (where ${DIA_LOCAL('ultima_actividad')} = ${HOY}::date)::int as activos_hoy,
            count(*) filter (where ultima_actividad > now() - interval '7 days')::int as activos_7_dias
          from public.profesionales`),
        query(`select coalesce(plan, 'sin_plan') as clave, count(*)::int as cantidad
               from public.profesionales group by 1 order by 2 desc`),
        query(`select profesion as clave, count(*)::int as cantidad
               from public.profesionales group by 1 order by 2 desc`),
        query(`select region as clave, count(*)::int as cantidad
               from public.profesionales group by 1 order by 2 desc limit 8`),
        query(`select d::date as dia, count(p.id)::int as cantidad
               from generate_series(${HOY} - interval '29 days', ${HOY}, interval '1 day') d
               left join public.profesionales p on ${DIA_LOCAL('p.creado_en')} = d::date
               group by d order by d`),
        query(`select d::date as dia,
                 coalesce((select sum(segundos) from public.uso_transcripcion u where ${DIA_LOCAL('u.creado_en')} = d::date), 0)::int as dictado_seg,
                 coalesce((select sum(duracion_seg) from public.transcripciones t
                           where t.estado = 'completada' and ${DIA_LOCAL('t.creado_en')} = d::date), 0)::int as archivos_seg
               from generate_series(${HOY} - interval '29 days', ${HOY}, interval '1 day') d
               order by d`),
        query(`select
                 coalesce((select sum(segundos) from public.uso_transcripcion where creado_en >= ${INICIO_MES}), 0)::int as dictado_seg,
                 coalesce((select sum(duracion_seg) from public.transcripciones
                           where estado = 'completada' and creado_en >= ${INICIO_MES}), 0)::int as archivos_seg,
                 coalesce((select sum(duracion_seg) from public.transcripciones
                           where estado = 'completada' and proveedor = 'groq' and creado_en >= ${INICIO_MES}), 0)::int as groq_seg`),
        query(`select
                 count(*)::int as total,
                 count(*) filter (where creado_en >= ${INICIO_MES})::int as mes,
                 count(*) filter (where estado = 'completada')::int as completadas,
                 count(*) filter (where estado = 'fallida')::int as fallidas,
                 count(*) filter (where estado in ('pendiente_subida', 'procesando'))::int as en_proceso
               from public.transcripciones`),
        query(`select p.id, p.nombre, p.apellidos, p.correo, p.profesion, p.especialidad, p.region,
                 coalesce(p.plan, 'sin_plan') as plan, p.creado_en, p.ultima_actividad,
                 coalesce((select sum(segundos) from public.uso_transcripcion u where u.profesional_id = p.id), 0)::int as dictado_seg,
                 coalesce((select sum(duracion_seg) from public.transcripciones t
                           where t.profesional_id = p.id and t.estado = 'completada'), 0)::int as archivos_seg
               from public.profesionales p
               order by p.creado_en desc limit 200`),
      ]);

    // Ventas estimadas del mes: suscripciones mensuales activas + paquetes elegidos este mes.
    const { rows: ventas } = await query(`select
        count(*) filter (where plan = 'mensual')::int as mensual,
        count(*) filter (where plan = 'horas-5' and creado_en >= ${INICIO_MES})::int as horas5,
        count(*) filter (where plan = 'horas-15' and creado_en >= ${INICIO_MES})::int as horas15
      from public.profesionales`);

    const mes = minutosMes.rows[0];
    res.json({
      generado: new Date().toISOString(),
      minutosConectado: MINUTOS_CONECTADO,
      usuarios: usuarios.rows[0],
      planes: planes.rows,
      profesiones: profesiones.rows,
      regiones: regiones.rows,
      registrosPorDia: registrosDia.rows,
      minutosPorDia: minutosDia.rows,
      minutosMes: mes,
      archivos: archivos.rows[0],
      finanzas: estimarFinanzas({
        ventas: { mensual: ventas[0].mensual, paquetes: { 'horas-5': ventas[0].horas5, 'horas-15': ventas[0].horas15 } },
        precios: PRECIO_PLAN,
        // Solo los audios subidos pasan por un proveedor (Transcribe o Groq); el dictado lo reconoce el navegador.
        minutosTranscribe: (mes.archivos_seg - mes.groq_seg) / 60,
        minutosGroq: mes.groq_seg / 60,
        supuestos: finanzas,
      }),
      profesionales: lista.rows,
    });
  });

  return r;
}

/**
 * Marca la última actividad del profesional con sesión (como máximo una vez por minuto).
 * No retrasa la respuesta: si falla, solo se registra.
 */
export function registrarActividad() {
  return (req, _res, next) => {
    // No crítico: ni un error síncrono (base sin iniciar) ni uno asíncrono corta la petición.
    Promise.resolve()
      .then(() =>
        query(
          `update public.profesionales set ultima_actividad = now()
           where id = $1 and (ultima_actividad is null or ultima_actividad < now() - interval '1 minute')`,
          [req.usuario.id],
        ),
      )
      .catch((err) => console.error('No se pudo registrar la actividad:', err.message));
    next();
  };
}
