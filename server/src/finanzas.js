// Estimación de ganancias y pérdidas del mes para el panel de administración.
// Mientras no haya pagos reales, los ingresos se estiman con el plan que eligió cada profesional.

/**
 * @param ventas      { mensual: n° de profesionales con plan mensual, paquetes: { 'horas-5': n, 'horas-15': n } }
 * @param precios     precio con IVA de cada plan (PRECIO_PLAN)
 * @param minutosTranscribe minutos procesados por Amazon Transcribe en el mes
 * @param minutosGroq minutos procesados por Whisper en Groq en el mes
 * @param supuestos   { dolar, costoFijoUsd, tarifaTranscribeUsdMin, tarifaGroqUsdMin?, iva, comision }
 */
export function estimarFinanzas({ ventas, precios, minutosTranscribe, minutosGroq = 0, supuestos }) {
  const lineas = [
    { concepto: 'Plan 30 horas al mes', cantidad: ventas.mensual, precio: precios.mensual },
    { concepto: 'Paquete 5 horas', cantidad: ventas.paquetes['horas-5'] ?? 0, precio: precios['horas-5'] },
    { concepto: 'Paquete 15 horas', cantidad: ventas.paquetes['horas-15'] ?? 0, precio: precios['horas-15'] },
  ].map((l) => ({ ...l, total: l.cantidad * l.precio }));

  const bruto = lineas.reduce((s, l) => s + l.total, 0);
  const iva = bruto - bruto / (1 + supuestos.iva);
  const comision = bruto * supuestos.comision;
  const ingresoNeto = bruto - iva - comision;

  const costoTranscripcion =
    (minutosTranscribe * supuestos.tarifaTranscribeUsdMin + minutosGroq * (supuestos.tarifaGroqUsdMin ?? 0)) * supuestos.dolar;
  const costoFijo = supuestos.costoFijoUsd * supuestos.dolar;
  const costos = costoTranscripcion + costoFijo;

  const redondear = (v) => Math.round(v);
  return {
    lineas,
    bruto: redondear(bruto),
    iva: redondear(iva),
    comision: redondear(comision),
    ingresoNeto: redondear(ingresoNeto),
    costoTranscripcion: redondear(costoTranscripcion),
    costoFijo: redondear(costoFijo),
    costos: redondear(costos),
    resultado: redondear(ingresoNeto - costos),
    supuestos,
  };
}
