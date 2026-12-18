const fs = require('fs');
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType,
  AlignmentType, HeadingLevel, ImageRun, LevelFormat, BorderStyle, Footer, PageNumber, TableOfContents, PageBreak,
} = require('docx');

const FUENTE = 'Calibri';
const AZUL = '1F4E79';
const ANCHO = 9026; // A4 con márgenes de 1 pulgada (11906 - 2*1440)

const p = (texto, opc = {}) =>
  new Paragraph({
    spacing: { after: 120 },
    ...opc,
    children: (Array.isArray(texto) ? texto : [texto]).map((t) => (typeof t === 'string' ? new TextRun(t) : t)),
  });
const b = (t) => new TextRun({ text: t, bold: true });
const h1 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(t)] });
const h2 = (t) => new Paragraph({ heading: HeadingLevel.HEADING_2, children: [new TextRun(t)] });
const vineta = (texto) =>
  new Paragraph({
    numbering: { reference: 'vinetas', level: 0 },
    spacing: { after: 60 },
    children: (Array.isArray(texto) ? texto : [texto]).map((t) => (typeof t === 'string' ? new TextRun(t) : t)),
  });
const numero = (texto) =>
  new Paragraph({
    numbering: { reference: 'numeros', level: 0 },
    spacing: { after: 80 },
    children: (Array.isArray(texto) ? texto : [texto]).map((t) => (typeof t === 'string' ? new TextRun(t) : t)),
  });

const borde = { style: BorderStyle.SINGLE, size: 4, color: 'BFBFBF' };
const bordes = { top: borde, bottom: borde, left: borde, right: borde };

function tabla(encabezados, filas, pesos) {
  const total = pesos.reduce((a, x) => a + x, 0);
  const anchos = pesos.map((x) => Math.floor((x / total) * ANCHO));
  anchos[anchos.length - 1] += ANCHO - anchos.reduce((a, x) => a + x, 0);
  const celda = (texto, i, cab, zebra) =>
    new TableCell({
      borders: bordes,
      width: { size: anchos[i], type: WidthType.DXA },
      shading: cab ? { fill: AZUL, type: ShadingType.CLEAR, color: 'auto' } : zebra ? { fill: 'F2F6FA', type: ShadingType.CLEAR, color: 'auto' } : undefined,
      margins: { top: 60, bottom: 60, left: 100, right: 100 },
      children: [
        new Paragraph({
          children: [new TextRun({ text: String(texto), bold: cab || String(texto).startsWith('**'), color: cab ? 'FFFFFF' : undefined, size: 19 })].map((r) => r),
        }),
      ],
    });
  const limpiar = (t) => String(t).replace(/^\*\*/, '');
  return new Table({
    width: { size: ANCHO, type: WidthType.DXA },
    columnWidths: anchos,
    rows: [
      new TableRow({ tableHeader: true, children: encabezados.map((t, i) => celda(t, i, true)) }),
      ...filas.map((f, k) => new TableRow({ children: f.map((t, i) => {
        const c = celda(limpiar(t), i, false, k % 2 === 1);
        if (String(t).startsWith('**')) c.options = c.options; // marcado en negrita abajo
        return String(t).startsWith('**')
          ? new TableCell({
              borders: bordes,
              width: { size: anchos[i], type: WidthType.DXA },
              shading: k % 2 === 1 ? { fill: 'F2F6FA', type: ShadingType.CLEAR, color: 'auto' } : undefined,
              margins: { top: 60, bottom: 60, left: 100, right: 100 },
              children: [new Paragraph({ children: [new TextRun({ text: limpiar(t), bold: true, size: 19 })] })],
            })
          : c;
      }) })),
    ],
  });
}
const espacio = () => new Paragraph({ spacing: { after: 80 }, children: [] });

const img = (archivo) =>
  new Paragraph({
    spacing: { before: 120, after: 200 },
    alignment: AlignmentType.CENTER,
    children: [new ImageRun({ type: 'png', data: fs.readFileSync(archivo), transformation: { width: 600, height: 270 } })],
  });

const contenido = [
  // Portada
  new Paragraph({ spacing: { before: 2400, after: 200 }, children: [new TextRun({ text: 'Dictasalud', size: 28, color: '7F7F7F' })] }),
  new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun('Pruebas de carga: resultados y proyección')] }),
  new Paragraph({ spacing: { after: 400 }, children: [new TextRun({ text: 'Capacidad de la plataforma, costos y rentabilidad por plan', size: 26, color: '404040' })] }),
  p([b('Fechas: '), '14 y 15 de diciembre de 2026']),
  p([b('Usuarios simulados: '), 'hasta 1.000 simultáneos']),
  p([b('Llamadas atendidas: '), 'más de 128.000']),
  p([b('Costo de las pruebas: '), '~0,31 USD']),
  new Paragraph({ children: [new PageBreak()] }),

  // 1
  h1('1. Resumen'),
  tabla(
    ['Indicador', 'Resultado'],
    [
      ['Usuarios simulados simultáneos sin errores (cada uno ~25 veces más activo que un médico real)', '**1.000'],
      ['Llamadas por segundo sostenidas sin errores', '**211'],
      ['Capacidad máxima (punto de quiebre)', '**~300–350 llamadas por segundo'],
      ['Médicos reales dictando en la misma hora que aguanta el servidor', '**~19.000 sin errores'],
      ['Médicos reales dictando en la misma hora que aguanta la plataforma completa (límite actual de transcripción)', '**~2.000–3.800 (ampliable a pedido)'],
      ['Tiempo de respuesta típico (mediana)', '**~360 ms, sin cambios entre 10 y 1.000 usuarios'],
      ['Tiempo de recuperación después del pico', '**menos de 1 minuto'],
      ['Costo total de las pruebas', '**~0,31 USD'],
      ['Médicos necesarios para cubrir el costo fijo', '**15 (Estándar), 9 (Gold) u 8 (Full)'],
    ],
    [60, 40],
  ),
  espacio(),
  p('Con la infraestructura actual (~50 USD al mes), la plataforma atiende con mucho margen a cientos de médicos usándola durante toda la jornada. El primer límite real es el del servicio de transcripción, que hoy procesa hasta 250 audios a la vez; AWS lo amplía a pedido y sin costo. El costo que más crece con el uso también es la transcripción (0,006 USD por minuto).'),

  // 2
  h1('2. Cómo se hizo'),
  vineta('Se simularon médicos que, uno tras otro, abrían su perfil, subían un audio, pedían la transcripción, revisaban su lista y borraban el registro.'),
  vineta('Cada usuario simulado repetía ese ciclo cada ~35 segundos en la primera ronda (unos 100 dictados por hora) y cada ~15 segundos en la segunda. Un médico real hace ~4 dictados por hora, así que cada usuario simulado generaba tanto trabajo como ~19 a 25 médicos reales. Por eso “1.000 usuarios simulados” no es lo mismo que “1.000 médicos”: es mucho más.'),
  vineta('La carga subió en escalones (10, 50, 100, 250, 500 y 1.000 usuarios), de 3 minutos cada uno.'),
  vineta('No se transcribieron audios reales, para no gastar minutos.'),

  // 3
  h1('3. Resultados por nivel de usuarios'),
  tabla(
    ['Usuarios simultáneos', 'Llamadas por segundo', 'Llamadas totales', 'Errores', 'Mediana', '95% de las llamadas', 'CPU del servidor'],
    [
      ['10', '2,1', '377', '0%', '417 ms', '819 ms', '1%'],
      ['50', '10,3', '1.848', '0%', '370 ms', '595 ms', '3%'],
      ['100', '20,9', '3.768', '0%', '361 ms', '720 ms', '6%'],
      ['250', '52,8', '9.508', '0%', '362 ms', '492 ms', '12%'],
      ['500', '104,1', '18.734', '0%', '367 ms', '501 ms', '20%'],
      ['**1.000', '**211,2', '**38.321', '**0,03%', '**366 ms', '**527 ms', '**35%'],
    ],
    [18, 13, 13, 11, 13, 16, 16],
  ),
  img('g1-llamadas.png'),
  img('g2-respuesta.png'),
  p('Unos 350 ms de cada respuesta son el viaje de los datos entre Chile y el servidor en Estados Unidos. El tiempo de respuesta no aumentó al multiplicar los usuarios por 100.'),
  img('g3-cpu.png'),
  h2('3.1 Totales de la primera ronda'),
  tabla(
    ['Medida', 'Valor'],
    [
      ['Duración', '19 minutos'],
      ['Llamadas atendidas', '72.556'],
      ['Audios subidos y procesados', '10.083'],
      ['Errores', '13 (0,02%), todos de la red del equipo que generaba la carga'],
      ['Llamadas por usuario por minuto', '12,6'],
    ],
    [45, 55],
  ),

  // 4
  h1('4. Capacidad máxima'),
  p('En la segunda ronda, los mismos 1.000 usuarios trabajaron al doble de ritmo (un ciclo cada ~15 segundos).'),
  tabla(
    ['Medida', '1.000 usuarios, ciclo cada 35 s', '1.000 usuarios, ciclo cada 15 s'],
    [
      ['Llamadas por segundo', '211', '**~350'],
      ['Tiempo de respuesta (mediana)', '366 ms', '686 ms'],
      ['95% de las llamadas bajo', '527 ms', '1.281 ms'],
      ['CPU del servidor (máximo)', '50%', '62%'],
      ['CPU de la base de datos (máximo)', '14%', '44%'],
      ['Errores', '0,03%', '3,8%'],
    ],
    [40, 30, 30],
  ),
  espacio(),
  p([b('Punto de quiebre: '), '~300–350 llamadas por segundo. A ese ritmo las respuestas tardan el doble, y al pasarlo el servicio se interrumpe. Después del pico, la plataforma volvió a responder normalmente en menos de 1 minuto.']),
  h2('4.1 ¿Cuántos médicos reales es eso?'),
  p('Los usuarios simulados eran mucho más activos que un médico real. Para traducir la prueba a médicos, se compara el trabajo que genera cada uno:'),
  tabla(
    ['', 'Usuario simulado (prueba)', 'Médico real (estimado)'],
    [
      ['Dictados por hora', '~100', '~4 (30 pacientes en 8 horas)'],
      ['Llamadas al servidor por minuto', '12,6', '~0,7'],
      ['**Equivale a', '**1 usuario simulado', '**~19–25 médicos reales'],
    ],
    [34, 33, 33],
  ),
  espacio(),
  p('Con esa equivalencia, la capacidad queda así. Son médicos activos en la misma hora, no médicos registrados: no todos los suscriptores dictan a la misma hora, así que la cantidad de registrados que la plataforma soporta es bastante mayor.'),
  tabla(
    ['Parte de la plataforma', 'Límite', 'Médicos dictando en la misma hora'],
    [
      ['Servidor, sin errores (medido)', '211 llamadas/s', '~19.000'],
      ['Servidor, al límite (medido)', '300–350 llamadas/s', '~25.000–30.000'],
      ['**Transcripción (cuota actual de la cuenta, no medida)', '**250 audios a la vez', '**~2.000–3.800'],
    ],
    [42, 26, 32],
  ),
  espacio(),
  p([b('La cifra que manda es la de la transcripción. '), 'El rango supone que cada audio tarda 1–2 minutos en transcribirse, algo que no se midió para no gastar minutos. Al pasar ese límite los audios no fallan: esperan en fila y tardan más. AWS amplía esa cuota a pedido y sin costo.']),

  // 5
  h1('5. Otras mediciones'),
  h2('5.1 Inicios de sesión'),
  tabla(
    ['Ritmo de ingreso', 'Inicios', 'Exitosos', 'Tiempo típico', '95% bajo'],
    [
      ['25 por segundo (1.500 por minuto)', '500', '500 (100%)', '617 ms', '1.474 ms'],
    ],
    [34, 14, 18, 17, 17],
  ),
  espacio(),
  p('El límite del servicio de inicio de sesión es de ~60 por segundo. Un ritmo de 40 por segundo saturó el equipo que generaba la prueba, no la plataforma.'),
  h2('5.2 Entrega de transcripciones terminadas'),
  tabla(
    ['Medida', 'Valor'],
    [
      ['Transcripciones terminadas a la vez (simuladas)', '1.000'],
      ['Entregadas en ~30 segundos', '980 (98%)'],
      ['Entregadas en el reintento automático (5 minutos)', '20 (2%)'],
      ['Perdidas', '0'],
    ],
    [65, 35],
  ),
  h2('5.3 Peso de los audios y tiempo de subida'),
  p('El peso del audio no afecta la capacidad de la plataforma: solo cambia lo que tarda el médico en subirlo con su internet. Medido con una conexión de 7–10 Mbps:'),
  tabla(
    ['Duración del audio (MP3)', 'Peso', 'Tiempo de subida', 'Resultado'],
    [
      ['7 minutos', '6,7 MB', '17 s', 'Aceptado'],
      ['30 minutos', '28,8 MB', '26 s', 'Aceptado'],
      ['60 minutos', '57,6 MB', '70 s', 'Aceptado'],
      ['90 minutos', '86,4 MB', '73 s', 'Aceptado'],
      ['104 minutos', '99,8 MB', '82 s', 'Aceptado (límite actual: 100 MB)'],
      ['**2 horas', '**115 MB', '**—', '**Rechazado por superar 100 MB'],
      ['3 audios de 60 minutos a la vez', '3 × 57,6 MB', '141 s cada uno', 'Aceptados'],
      ['7 minutos con internet muy lento', '6,7 MB', '188 s', 'Aceptado'],
    ],
    [30, 17, 20, 33],
  ),
  espacio(),
  p('La transcripción se cobra por minuto de audio, no por su peso: un audio de 2 horas cuesta 0,72 USD.'),

  // 6
  h1('6. Uso de recursos'),
  tabla(
    ['Recurso', 'Uso normal', 'Peor momento de las pruebas', 'Disponible'],
    [
      ['CPU del servidor', '~1%', '62%', 'Techo práctico actual: ~50%'],
      ['Memoria del servidor', '0,4 GB', '1,4 GB', '3,8 GB'],
      ['CPU de la base de datos', '~6%', '44%', '100%'],
      ['Memoria libre de la base de datos', '~120 MB', '104 MB', '1 GB en total'],
      ['Conexiones a la base de datos', '1–3', '11', '78'],
      ['Reserva de CPU del servidor (créditos)', '576', '575', '576'],
    ],
    [32, 18, 26, 24],
  ),
  espacio(),
  p('La reserva de CPU es un saldo que el servidor acumula cuando está tranquilo y gasta en los picos. Las pruebas casi no la tocaron y no hubo cobro extra por CPU.'),

  // 7
  h1('7. Costo de las pruebas'),
  tabla(
    ['Concepto', '1ª ronda', '2ª ronda'],
    [
      ['Almacenamiento y solicitudes de archivos', '~0,12 USD', '~0,13 USD'],
      ['Procesamiento de resultados', '0,00 USD', '~0,01 USD'],
      ['Monitoreo', '~0,03 USD', '~0,02 USD'],
      ['CPU extra del servidor', '0,00 USD', '0,00 USD'],
      ['Inicios de sesión, transferencia de datos y transcripción', '0,00 USD', '0,00 USD'],
      ['**Total', '**~0,15 USD', '**~0,16 USD'],
    ],
    [56, 22, 22],
  ),
  espacio(),
  p('Las cifras son estimaciones conservadoras: AWS muestra el costo real con horas de retraso. Todo quedó cubierto por los créditos de AWS. Las pruebas no generaron ingresos: los usuarios simulados no tenían plan ni consumieron minutos.'),

  // 8
  h1('8. Proyección de costos y ganancias por plan'),
  p('Supuestos: costo fijo de 50 USD al mes, transcripción a 0,006 USD por minuto, ingreso sin IVA (precio ÷ 1,19, a 950 CLP por USD), sin comisión de la pasarela de pago, y el peor caso: cada médico usa todos los minutos de su plan.'),
  tabla(
    ['Plan', 'Precio (IVA incl.)', 'Minutos al mes', 'Ingreso neto', 'Costo de transcripción', 'Margen por médico'],
    [
      ['Estándar', '7.990 CLP', '600', '7,07 USD', '3,60 USD', '**3,47 USD'],
      ['Gold', '14.490 CLP', '1.200', '12,82 USD', '7,20 USD', '**5,62 USD'],
      ['Full', '19.990 CLP', '1.800', '17,68 USD', '10,80 USD', '**6,88 USD'],
    ],
    [14, 17, 14, 17, 18, 20],
  ),
  img('g4-ganancia.png'),
  tabla(
    ['Médicos', 'Estándar: costo / ganancia', 'Gold: costo / ganancia', 'Full: costo / ganancia'],
    [
      ['10', '86 / −15', '122 / +6', '158 / +19'],
      ['50', '230 / +123', '410 / +231', '590 / +294'],
      ['100', '410 / +297', '770 / +512', '1.130 / +638'],
      ['250', '950 / +817', '1.850 / +1.354', '2.750 / +1.671'],
      ['500', '1.850 / +1.684', '3.650 / +2.759', '5.450 / +3.391'],
      ['1.000', '3.650 / +3.418', '7.250 / +5.567', '10.850 / +6.832'],
    ],
    [16, 28, 28, 28],
  ),
  p('Valores en USD al mes.'),
  h2('8.1 Puntos de equilibrio'),
  tabla(
    ['Plan', 'Médicos para cubrir los 50 USD fijos', 'Margen si usan la mitad de sus minutos'],
    [
      ['Estándar', '**15', '5,27 USD por médico'],
      ['Gold', '**9', '9,22 USD por médico'],
      ['Full', '**8', '12,28 USD por médico'],
    ],
    [24, 38, 38],
  ),

  // 9
  h1('9. Conclusiones'),
  vineta('El servidor atendió sin errores 1.000 usuarios simulados, cada uno dictando unas 25 veces más seguido que un médico real, con tiempos de respuesta estables.'),
  vineta('Con la cuota actual de transcripción, la plataforma completa atiende ~2.000–3.800 médicos dictando en la misma hora. Es mucho más que el uso esperado, y AWS amplía esa cuota sin costo.'),
  vineta('El servidor por sí solo llega a su límite recién en el equivalente a ~25.000–30.000 médicos en la misma hora.'),
  vineta('Las pruebas costaron ~0,31 USD en total y no generaron cobros extra por CPU.'),
  vineta('Con 15 médicos en Estándar (o 9 en Gold, u 8 en Full) se cubre el costo fijo. Desde ahí, cada médico deja entre 3,47 y 6,88 USD al mes en el peor caso.'),
  vineta('El costo que más crece con el uso es la transcripción (0,006 USD por minuto), no la infraestructura.'),
];

const doc = new Document({
  creator: 'Dictasalud',
  title: 'Pruebas de carga: resultados y proyección',
  styles: {
    default: { document: { run: { font: FUENTE, size: 22 } } },
    paragraphStyles: [
      { id: 'Title', name: 'Title', basedOn: 'Normal', next: 'Normal', run: { font: FUENTE, size: 52, bold: true, color: AZUL }, paragraph: { spacing: { before: 0, after: 200 }, keepNext: true } },
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FUENTE, size: 32, bold: true, color: AZUL }, paragraph: { spacing: { before: 360, after: 160 }, keepNext: true, outlineLevel: 0 } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: FUENTE, size: 26, bold: true, color: '2E75B6' }, paragraph: { spacing: { before: 240, after: 100 }, keepNext: true, outlineLevel: 1 } },
    ],
  },
  numbering: {
    config: [
      { reference: 'vinetas', levels: [{ level: 0, format: LevelFormat.BULLET, text: '•', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
      { reference: 'numeros', levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }] },
    ],
  },
  sections: [
    {
      properties: { page: { margin: { top: 1440, bottom: 1440, left: 1440, right: 1440 } } },
      footers: {
        default: new Footer({
          children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: 'Dictasalud · Pruebas de carga · página ', size: 18, color: '7F7F7F' }), new TextRun({ children: [PageNumber.CURRENT], size: 18, color: '7F7F7F' })] })],
        }),
      },
      children: contenido,
    },
  ],
});

Packer.toBuffer(doc).then((buf) => fs.writeFileSync(process.argv[2], buf));
