import { z } from 'zod';

// Validación de un lugar de trabajo, con la misma forma que usa la web.
const texto = (max) => z.string().trim().min(1).max(max);

const esquemaCentro = z.object({
  id: texto(40),
  nombre: texto(200),
  comuna: texto(80),
  tipo: texto(120),
  categoria: z.enum(['aps', 'urgencia', 'hospital', 'privado', 'especialidad', 'otro']),
  sistema: z.enum(['publico', 'privado']),
  direccion: z.string().trim().max(200).optional(),
});

export const esquemaLugar = z.discriminatedUnion('tipo', [
  z.object({ tipo: z.literal('centro'), region: texto(80), centro: esquemaCentro }),
  z.object({ tipo: z.literal('particular'), region: texto(80), nombre: texto(120) }),
]);

const sinTildes = (t) => t.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** Identifica el lugar para no guardarlo dos veces. */
export function claveLugar(lugar) {
  return lugar.tipo === 'centro' ? `centro:${lugar.centro.id}` : `particular:${sinTildes(lugar.nombre)}`;
}
