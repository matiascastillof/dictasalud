import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db.js';
import { ErrorHttp } from '../errores.js';
import { ErrorProveedor } from '../proveedores/errores.js';
import { estructurarInforme } from '../proveedores/informe/index.js';
import { SISTEMA, esquemaInforme, mensajeUsuario } from '../ia/informe.js';

export const MAX_CARACTERES = 30_000;

const esquemaPedido = z
  .object({
    texto: z
      .string({ required_error: 'Falta el texto del dictado.' })
      .trim()
      .min(20, 'El dictado es muy corto para ordenarlo.')
      .max(MAX_CARACTERES, `El dictado supera los ${MAX_CARACTERES.toLocaleString('es-CL')} caracteres.`),
    motivo: z.string().trim().max(200).optional(),
  })
  .strict();

/** Cuenta en la base las llamadas y tokens de cada profesional por día (tabla consumo_ia, sql/008). */
export function consumoEnBd(zona = 'America/Santiago') {
  return {
    async contar(profesional) {
      const { rows } = await query(
        `insert into public.consumo_ia (profesional_id, dia, llamadas)
         values ($1, (now() at time zone $2)::date, 1)
         on conflict (profesional_id, dia) do update set llamadas = public.consumo_ia.llamadas + 1
         returning llamadas, dia`,
        [profesional, zona],
      );
      return rows[0];
    },
    async tokens(profesional, dia, entrada, salida) {
      await query(
        `update public.consumo_ia set tokens_entrada = tokens_entrada + $3, tokens_salida = tokens_salida + $4
          where profesional_id = $1 and dia = $2`,
        [profesional, dia, entrada, salida],
      );
    },
  };
}

/**
 * Informe ordenado con IA: recibe el dictado y devuelve el informe corregido y por secciones,
 * con las palabras dudosas para que el profesional las revise. No guarda el texto clínico
 * ni lo escribe en los logs: solo cuenta las llamadas y los tokens en consumo_ia.
 *
 * - proveedor(): el proveedor de informe activo (src/proveedores, INFORME_PROVEEDOR).
 * - cuotaDiaria: llamadas por día (hora de Chile) y profesional.
 * - consumo: dónde se cuentan las llamadas (la base; se reemplaza en las pruebas).
 */
export function rutasInformes({ proveedor, cuotaDiaria = 60, consumo = consumoEnBd(), maxTokens = 8000 }) {
  const r = Router();

  r.post('/informes/estructurar', async (req, res) => {
    const { texto, motivo } = esquemaPedido.parse(req.body ?? {});
    const profesional = req.usuario.id;

    // La llamada se cuenta antes de ir al modelo: así un error no abre la puerta a abusos.
    const cuenta = await consumo.contar(profesional);
    if (cuenta.llamadas > cuotaDiaria) {
      throw new ErrorHttp(429, 'Alcanzaste el máximo de informes ordenados con IA de hoy.', 'cuota_diaria');
    }

    let p;
    try {
      p = proveedor();
    } catch (err) {
      console.error(JSON.stringify({ evento: 'informe_ia_sin_proveedor', error: err?.message }));
      throw new ErrorHttp(503, 'El ordenado con IA no está disponible. Puedes descargar el informe igual.', 'no_disponible');
    }

    const uso = { entrada: 0, salida: 0, informado: false };
    const inicio = Date.now();
    let resultado;
    try {
      resultado = await estructurarInforme(p, {
        sistema: SISTEMA,
        texto: mensajeUsuario(texto, motivo),
        validar: (o) => esquemaInforme.parse(o),
        maxTokens,
        alUso: ({ entrada, salida }) => {
          uso.entrada += entrada ?? 0;
          uso.salida += salida ?? 0;
          uso.informado = true;
        },
      });
    } catch (err) {
      if (!(err instanceof ErrorProveedor)) throw err;
      console.error(JSON.stringify({ evento: 'informe_ia_error', proveedor: p.nombre, codigo: err.codigo }));
      if (err.codigo === 'informe_invalido') {
        throw new ErrorHttp(502, 'La IA no devolvió un informe válido. Inténtalo de nuevo o descárgalo sin ordenar.', 'informe_invalido');
      }
      throw new ErrorHttp(503, 'El ordenado con IA no está disponible ahora. Inténtalo en un momento o descarga el informe igual.', 'no_disponible');
    } finally {
      if (uso.informado) {
        await Promise.resolve()
          .then(() => consumo.tokens(profesional, cuenta.dia, uso.entrada, uso.salida))
          .catch((e) => console.error('No se pudo registrar el consumo de IA:', e?.code ?? e?.message));
      }
    }

    console.log(
      JSON.stringify({ evento: 'informe_ia', proveedor: resultado.proveedor, ms: Date.now() - inicio, tokens: uso.entrada + uso.salida }),
    );
    res.json({ informe: resultado.informe, proveedor: resultado.proveedor, modelo: resultado.modelo });
  });

  return r;
}
