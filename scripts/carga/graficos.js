// Genera gráficos SVG (a 2x) para el informe; luego se pasan a PNG con LibreOffice.
const fs = require('fs');
const S = 2; // escala
const W = 800 * S, H = 360 * S;
const TXT = '#1f1f1f', TXT2 = '#595959', GRID = '#e6e6e6', EJE = '#bfbfbf';
const AZUL = '#257de0', NARANJA = '#f47230', AQUA = '#00b894';
const font = `font-family="Calibri, Arial, sans-serif"`;
const fmt = (n) => n.toLocaleString('es-CL');

function marco(titulo, subt) {
  return `<rect width="${W}" height="${H}" fill="#ffffff"/>` +
    `<text x="${20 * S}" y="${30 * S}" ${font} font-size="${17 * S}" font-weight="bold" fill="${TXT}">${titulo}</text>` +
    (subt ? `<text x="${20 * S}" y="${52 * S}" ${font} font-size="${12.5 * S}" fill="${TXT2}">${subt}</text>` : '');
}
const area = { x0: 70 * S, x1: 780 * S, y0: 300 * S, y1: 80 * S };

function ejeY(max, pasos, sufijo = '') {
  let s = '';
  for (let i = 0; i <= pasos; i++) {
    const v = (max / pasos) * i;
    const y = area.y0 - ((area.y0 - area.y1) * i) / pasos;
    s += `<line x1="${area.x0}" x2="${area.x1}" y1="${y}" y2="${y}" stroke="${i ? GRID : EJE}" stroke-width="${S}"/>`;
    s += `<text x="${area.x0 - 10 * S}" y="${y + 4 * S}" text-anchor="end" ${font} font-size="${11.5 * S}" fill="${TXT2}">${fmt(Math.round(v))}${sufijo}</text>`;
  }
  return s;
}
const barra = (x, y, w, h, color) => {
  // extremo superior redondeado (4px), base recta sobre el eje
  const r = Math.min(4 * S, h / 2, w / 2);
  return `<path d="M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z" fill="${color}"/>`;
};

function barras({ archivo, titulo, subt, cats, series, max, pasos, sufijo = '', etiquetaX, valorFmt = fmt }) {
  let s = marco(titulo, subt) + ejeY(max, pasos, sufijo);
  const n = cats.length, k = series.length;
  const banda = (area.x1 - area.x0) / n;
  const anchoB = Math.min(46 * S, (banda * 0.62) / k);
  cats.forEach((c, i) => {
    const cx = area.x0 + banda * (i + 0.5);
    series.forEach((ser, j) => {
      const v = ser.valores[i];
      const h = ((area.y0 - area.y1) * Math.abs(v)) / max;
      const x = cx - (anchoB * k + 2 * S * (k - 1)) / 2 + j * (anchoB + 2 * S);
      if (v >= 0) s += barra(x, area.y0 - h, anchoB, h, ser.color);
      else s += `<rect x="${x}" y="${area.y0}" width="${anchoB}" height="${Math.max(h, S)}" fill="${ser.color}"/>`;
      const yt = v >= 0 ? area.y0 - h - 6 * S : area.y0 - 6 * S;
      s += `<text x="${x + anchoB / 2}" y="${yt}" text-anchor="middle" ${font} font-size="${(k > 2 ? 9.5 : 10.5) * S}" fill="${TXT}">${valorFmt(v)}</text>`;
    });
    s += `<text x="${cx}" y="${area.y0 + 20 * S}" text-anchor="middle" ${font} font-size="${12 * S}" fill="${TXT}">${c}</text>`;
  });
  if (etiquetaX) s += `<text x="${(area.x0 + area.x1) / 2}" y="${area.y0 + 42 * S}" text-anchor="middle" ${font} font-size="${11.5 * S}" fill="${TXT2}">${etiquetaX}</text>`;
  if (k > 1) s += leyenda(series);
  fs.writeFileSync(archivo, `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${s}</svg>`);
}

function leyenda(series) {
  let x = W - 20 * S, s = '';
  for (const ser of [...series].reverse()) {
    const w = ser.nombre.length * 7.2 * S + 22 * S;
    x -= w;
    s += `<rect x="${x}" y="${21 * S}" width="${12 * S}" height="${12 * S}" rx="${2 * S}" fill="${ser.color}"/>`;
    s += `<text x="${x + 17 * S}" y="${31 * S}" ${font} font-size="${12 * S}" fill="${TXT}">${ser.nombre}</text>`;
    x -= 10 * S;
  }
  return s;
}

function lineas({ archivo, titulo, subt, cats, series, min, max, pasos, etiquetaX }) {
  let s = marco(titulo, subt);
  // eje Y con mínimo negativo
  for (let i = 0; i <= pasos; i++) {
    const v = min + ((max - min) / pasos) * i;
    const y = area.y0 - ((area.y0 - area.y1) * i) / pasos;
    s += `<line x1="${area.x0}" x2="${area.x1 - 60 * S}" y1="${y}" y2="${y}" stroke="${Math.abs(v) < 1e-9 ? EJE : GRID}" stroke-width="${S}"/>`;
    s += `<text x="${area.x0 - 10 * S}" y="${y + 4 * S}" text-anchor="end" ${font} font-size="${11.5 * S}" fill="${TXT2}">${fmt(Math.round(v))}</text>`;
  }
  const xs = (i) => area.x0 + 20 * S + ((area.x1 - 60 * S - area.x0 - 40 * S) * i) / (cats.length - 1);
  const ys = (v) => area.y0 - ((area.y0 - area.y1) * (v - min)) / (max - min);
  cats.forEach((c, i) => {
    s += `<text x="${xs(i)}" y="${area.y0 + 20 * S}" text-anchor="middle" ${font} font-size="${12 * S}" fill="${TXT}">${c}</text>`;
  });
  for (const ser of series) {
    s += `<polyline fill="none" stroke="${ser.color}" stroke-width="${2.5 * S}" stroke-linejoin="round" points="${ser.valores.map((v, i) => `${xs(i)},${ys(v)}`).join(' ')}"/>`;
    ser.valores.forEach((v, i) => {
      s += `<circle cx="${xs(i)}" cy="${ys(v)}" r="${4.5 * S}" fill="${ser.color}" stroke="#ffffff" stroke-width="${2 * S}"/>`;
    });
    const ult = ser.valores[ser.valores.length - 1];
    s += `<text x="${xs(cats.length - 1) + 10 * S}" y="${ys(ult) + 4 * S + (ser.dy ?? 0) * S}" ${font} font-size="${12 * S}" fill="${TXT}">${ser.nombre}</text>`;
  }
  if (etiquetaX) s += `<text x="${(area.x0 + area.x1 - 60 * S) / 2}" y="${area.y0 + 42 * S}" text-anchor="middle" ${font} font-size="${11.5 * S}" fill="${TXT2}">${etiquetaX}</text>`;
  s += leyenda(series);
  fs.writeFileSync(archivo, `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${s}</svg>`);
}

const niveles = ['10', '50', '100', '250', '500', '1.000'];
barras({
  archivo: 'g1-llamadas.svg', titulo: 'Llamadas atendidas por segundo', subt: 'Primera ronda: cada usuario dictaba cada ~35 segundos. Sin errores del servidor.',
  cats: niveles, series: [{ nombre: 'Llamadas por segundo', color: AZUL, valores: [2.1, 10.3, 20.9, 52.8, 104.1, 211.2] }],
  max: 250, pasos: 5, etiquetaX: 'Usuarios simultáneos', valorFmt: (v) => v.toLocaleString('es-CL', { maximumFractionDigits: 1 }),
});
barras({
  archivo: 'g2-respuesta.svg', titulo: 'Tiempo de respuesta (milisegundos)', subt: 'La mediana se mantuvo plana mientras la carga crecía 100 veces.',
  cats: niveles, series: [
    { nombre: 'Mediana', color: AZUL, valores: [417, 370, 361, 362, 367, 366] },
    { nombre: '95% de las llamadas', color: NARANJA, valores: [819, 595, 720, 492, 501, 527] },
  ],
  max: 1000, pasos: 5, etiquetaX: 'Usuarios simultáneos',
});
barras({
  archivo: 'g3-cpu.svg', titulo: 'Uso promedio de CPU del servidor (%)', subt: 'La API usa uno de los dos núcleos: su techo práctico es el 50% del servidor.',
  cats: niveles, series: [{ nombre: 'CPU promedio', color: AZUL, valores: [1, 3, 6, 12, 20, 35] }],
  max: 50, pasos: 5, sufijo: '%', etiquetaX: 'Usuarios simultáneos', valorFmt: (v) => `${v}%`,
});
barras({
  archivo: 'g4-ganancia.svg', titulo: 'Ganancia mensual estimada por plan (USD)', subt: 'Peor caso: cada médico usa todos sus minutos. Ingreso sin IVA, menos 50 USD fijos y Transcribe.',
  cats: ['10', '50', '100', '250', '500', '1.000'],
  series: [
    { nombre: 'Estándar', color: AZUL, valores: [-15, 123, 297, 817, 1684, 3418] },
    { nombre: 'Gold', color: NARANJA, valores: [6, 231, 512, 1354, 2759, 5567] },
    { nombre: 'Full', color: AQUA, valores: [19, 294, 638, 1671, 3391, 6832] },
  ],
  max: 7000, pasos: 7, etiquetaX: 'Médicos suscritos', valorFmt: (v) => (v < 0 ? '−' + fmt(-v) : fmt(v)),
});
