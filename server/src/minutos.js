// Minutos de transcripción incluidos en cada plan (mismos id que src/data/planes.ts).
// null = sin límite. Los paquetes de horas se descuentan en total; el mensual se reinicia cada mes.

export const SEGUNDOS_PLAN = {
  'horas-5': 5 * 3600,
  'horas-15': 15 * 3600,
  mensual: null,
};

/** Plan que se aplica a quien todavía no tiene uno guardado (cuentas creadas antes de elegir plan). */
export const PLAN_POR_DEFECTO = 'horas-5';

/** Una transcripción no puede durar más de esto (evita cifras absurdas). */
export const MAX_SEGUNDOS_TRANSCRIPCION = 4 * 3600;

export function planEfectivo(plan) {
  return plan && plan in SEGUNDOS_PLAN ? plan : PLAN_POR_DEFECTO;
}

/** Si los minutos se cuentan en total o desde el inicio del mes. */
export const periodoDe = (plan) => (planEfectivo(plan) === 'mensual' ? 'mes' : 'total');

/** Resumen que ve la web: usados, incluidos (o null) y restantes (o null). */
export function resumenUso(plan, segundosUsados) {
  const efectivo = planEfectivo(plan);
  const incluidos = SEGUNDOS_PLAN[efectivo];
  return {
    plan: efectivo,
    periodo: periodoDe(efectivo),
    segundosUsados,
    segundosIncluidos: incluidos,
    segundosRestantes: incluidos === null ? null : Math.max(0, incluidos - segundosUsados),
  };
}

/** Segundos que se pueden descontar ahora: nunca más de lo que queda. */
export function segundosACobrar(resumen, solicitados) {
  if (resumen.segundosRestantes === null) return solicitados;
  return Math.min(solicitados, resumen.segundosRestantes);
}
