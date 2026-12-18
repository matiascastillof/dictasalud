// Informe clínico final de la consulta, en PDF (impresión del navegador) y Word (.docx).
import type { Lugar } from '../components/LugarTrabajo'
import type { Profesion } from '../data/especialidades'
import type { Perfil } from '../services/profesionales'
import { ajustar, type ImagenPng } from './imagen'
import { escapar, tablaParaInforme, type TablaEscala, type TablaInforme } from './informe'
import { seccionesConTexto, type SeccionesInforme } from '../data/plantillaInforme'
import { formatearRut } from './rut'
import { TITULOS_IA, type SeccionesIa } from './informeIa'

export type DatosInforme = {
  folio: string
  emitido: Date
  perfil: Perfil
  lugar: Lugar | null
  logo: ImagenPng | null
  /** Solo para cirujanos con firma guardada. */
  firma: ImagenPng | null
  motivo: string
  /** Informe ordenado con IA: diagnóstico, indicaciones y hallazgos, antes del motivo. */
  arriba: { titulo: string; texto: string }[]
  /** Secciones del formato ya numeradas ("1. Antecedentes de ingreso"), solo las que tienen texto. */
  secciones: { titulo: string; texto: string }[]
  escalas: TablaInforme[]
  diagnostico: string
}

const TITULO_PROFESIONAL: Record<Profesion, string> = {
  medico: 'Médico Cirujano',
  odontologo: 'Cirujano Dentista',
  enfermero: 'Enfermero/a',
  matrona: 'Matrón/a',
  kinesiologo: 'Kinesiólogo/a',
  nutricionista: 'Nutricionista',
  psicologo: 'Psicólogo/a',
  fonoaudiologo: 'Fonoaudiólogo/a',
  tecnologo: 'Tecnólogo/a Médico/a',
  terapeuta: 'Terapeuta Ocupacional',
  quimico: 'Químico/a Farmacéutico/a',
  tens: 'Técnico en Enfermería de Nivel Superior',
  podologo: 'Podólogo/a',
}

/** AAAA-MM-DD en la hora local (no UTC). */
const fechaIso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

export function nuevoFolio(fecha = new Date()): string {
  const dia = fechaIso(fecha).replace(/-/g, '')
  const azar = crypto.randomUUID().replace(/-/g, '').slice(0, 5).toUpperCase()
  return `DM-${dia}-${azar}`
}

const fecha = (d: Date) => d.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' })
const hora = (d: Date) => d.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })

function lineasLugar(lugar: Lugar | null): { nombre: string; detalle: string[] } {
  if (!lugar) return { nombre: 'Consulta profesional', detalle: [] }
  if (lugar.tipo === 'particular') return { nombre: lugar.nombre, detalle: ['Consulta particular', lugar.region] }
  const c = lugar.centro
  return {
    nombre: c.nombre,
    detalle: [c.tipo, [c.direccion, c.comuna].filter(Boolean).join(', '), `Región ${lugar.region}`].filter(Boolean),
  }
}

const parrafos = (t: string) =>
  t
    .trim()
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)

/** Una línea de una sección: "- texto" es viñeta y "Etiqueta: texto" lleva la etiqueta en negrita. */
function linea(p: string): { vineta: boolean; etiqueta: string | null; texto: string } {
  const vineta = /^[-•]\s+/.test(p)
  const sinVineta = p.replace(/^[-•]\s+/, '')
  const m = sinVineta.match(/^(\p{L}[^:]{1,45}):\s+(.+)$/u)
  return m ? { vineta, etiqueta: m[1], texto: m[2] } : { vineta, etiqueta: null, texto: sinVineta }
}

/** Filas "etiqueta: valor" de los datos de la atención, sin las vacías. */
function datosAtencion(d: DatosInforme): [string, string][] {
  const lugar = lineasLugar(d.lugar)
  const filas: [string, string][] = [
    ['Fecha', fecha(d.emitido)],
    ['Hora', hora(d.emitido)],
    ['Establecimiento', d.lugar ? lugar.nombre : ''],
    ['Profesional', `${d.perfil.nombre} ${d.perfil.apellidos}`],
    ['Especialidad', d.perfil.especialidad],
  ]
  return filas.filter(([, v]) => v.trim())
}

export function nombreArchivo(d: DatosInforme): string {
  return `Informe clínico ${fechaIso(d.emitido)}`
}

/* ------------------------------------------------------------------ PDF */

const estilos = (pie: string) => `
@page {
  size: A4;
  margin: 16mm 16mm 20mm;
  @bottom-left { content: "${pie}"; font: 8pt Arial, sans-serif; color: #6b7d7a; }
  @bottom-right { content: "Página " counter(page) " de " counter(pages); font: 8pt Arial, sans-serif; color: #6b7d7a; }
}
* { box-sizing: border-box; }
html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font: 10.5pt/1.5 Arial, Helvetica, sans-serif; color: #1c2a28; }
.encabezado { display: flex; align-items: center; gap: 16px; padding-bottom: 10px; border-bottom: 2.5px solid #0e7c6b; }
.encabezado img { display: block; object-fit: contain; }
.institucion { flex: 1; min-width: 0; }
.institucion strong { display: block; font-size: 13pt; color: #0d2623; }
.institucion span { display: block; font-size: 8.5pt; color: #55625f; }
.folio { text-align: right; font-size: 8.5pt; color: #55625f; white-space: nowrap; }
.folio strong { display: block; font-size: 10pt; color: #0d2623; }
h1 { margin: 18px 0 14px; text-align: center; font-size: 15pt; letter-spacing: 0.08em; color: #0d2623; }
h2 { margin: 18px 0 6px; padding-bottom: 3px; border-bottom: 1px solid #c3d4d1; font-size: 9.5pt; letter-spacing: 0.08em; text-transform: uppercase; color: #0e7c6b; break-after: avoid; }
p { margin: 0 0 6px; text-align: justify; }
p.vineta { position: relative; padding-left: 16px; }
p.vineta::before { content: '•'; position: absolute; left: 4px; }
.ficha { display: grid; grid-template-columns: 1fr; }
.ficha table { width: 100%; border-collapse: collapse; }
.ficha th, .ficha td { padding: 2px 0; text-align: left; vertical-align: top; font-size: 9.5pt; }
.ficha th { width: 42%; font-weight: 600; color: #55625f; }
.escala { width: 100%; margin: 8px 0 12px; border-collapse: collapse; font-size: 9.5pt; break-inside: avoid; }
.escala caption { padding-bottom: 4px; text-align: left; font-weight: 700; color: #0d2623; }
.escala th, .escala td { padding: 4px 8px; border: 1px solid #c3d4d1; text-align: left; }
.escala thead th { background: #e3f3f0; font-size: 8.5pt; text-transform: uppercase; letter-spacing: 0.04em; }
.escala td:last-child, .escala th:last-child { width: 1%; white-space: nowrap; text-align: right; }
.escala tfoot th { background: #f1f6f5; }
.firma { width: 260px; margin: 28px 0 0 auto; text-align: center; break-inside: avoid; font-size: 9.5pt; }
.firma .espacio { height: 70px; display: flex; align-items: flex-end; justify-content: center; }
.firma img { display: block; object-fit: contain; }
.firma .linea { margin-top: 4px; padding-top: 4px; border-top: 1px solid #1c2a28; }
.firma strong { display: block; font-size: 10pt; }
.firma span { display: block; color: #55625f; }
`

function tablaHtml(filas: [string, string][]): string {
  return `<table>${filas.map(([k, v]) => `<tr><th>${escapar(k)}</th><td>${escapar(v)}</td></tr>`).join('')}</table>`
}

function seccionHtml(titulo: string, texto: string): string {
  const ps = parrafos(texto)
  const html = ps.map((p) => {
    const l = linea(p)
    const contenido = `${l.etiqueta ? `<strong>${escapar(l.etiqueta)}:</strong> ` : ''}${escapar(l.texto)}`
    return `<p${l.vineta ? ' class="vineta"' : ''}>${contenido}</p>`
  })
  return ps.length ? `<h2>${escapar(titulo)}</h2>${html.join('')}` : ''
}

export function informeHtmlCompleto(d: DatosInforme): string {
  const lugar = lineasLugar(d.lugar)
  const atencion = datosAtencion(d)
  const logo = d.logo
    ? (() => {
        const t = ajustar(d.logo, 150, 64)
        return `<img src="${d.logo.dataUrl}" width="${t.ancho}" height="${t.alto}" alt="">`
      })()
    : ''
  const firma = d.firma
    ? (() => {
        const t = ajustar(d.firma, 220, 70)
        return `<img src="${d.firma.dataUrl}" width="${t.ancho}" height="${t.alto}" alt="Firma">`
      })()
    : ''
  const escalas = d.escalas.length
    ? `<h2>Escalas clínicas</h2>` +
      d.escalas
        .map(
          (t) =>
            `<table class="escala"><caption>${escapar(t.titulo)}</caption>` +
            `<thead><tr><th>Parámetro</th><th>Respuesta</th><th>Puntos</th></tr></thead><tbody>` +
            t.filas
              .map(
                (f) =>
                  `<tr><td>${escapar(f.parametro)}</td><td>${escapar(f.valor)}</td><td>${f.puntos ?? '—'}</td></tr>`,
              )
              .join('') +
            `</tbody><tfoot><tr><th colspan="2">${escapar(t.interpretacion)}</th><th>${escapar(t.total)}</th></tr></tfoot></table>`,
        )
        .join('')
    : ''

  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8">
<title>${escapar(nombreArchivo(d))}</title>
<style>${estilos(`Folio ${d.folio} · Emitido el ${fecha(d.emitido)} a las ${hora(d.emitido)}`)}</style>
</head><body>
<header class="encabezado">
  ${logo}
  <div class="institucion"><strong>${escapar(lugar.nombre)}</strong>${lugar.detalle.map((l) => `<span>${escapar(l)}</span>`).join('')}</div>
  <div class="folio"><strong>Folio ${d.folio}</strong>${fecha(d.emitido)} · ${hora(d.emitido)}</div>
</header>
<h1>INFORME DE ATENCIÓN</h1>
<div class="ficha">
  <section><h2>Datos de la atención</h2>${tablaHtml(atencion)}</section>
</div>
${d.arriba.map((x) => seccionHtml(x.titulo, x.texto)).join('\n')}
${seccionHtml('Motivo de consulta', d.motivo)}
${d.secciones.map((x) => seccionHtml(x.titulo, x.texto)).join('\n')}
${escalas}
${seccionHtml('Diagnóstico', d.diagnostico)}
<div class="firma">
  <div class="espacio">${firma}</div>
  <div class="linea">
    <strong>${escapar(`${d.perfil.nombre} ${d.perfil.apellidos}`)}</strong>
    <span>${escapar(TITULO_PROFESIONAL[d.perfil.profesion as Profesion] ?? d.perfil.profesion)}${d.perfil.especialidad ? ` · ${escapar(d.perfil.especialidad)}` : ''}</span>
    <span>RUT ${escapar(formatearRut(d.perfil.rut))}</span>
  </div>
</div>
</body></html>`
}

/** Abre el diálogo de impresión del navegador, donde se elige "Guardar como PDF". */
export function descargarPdf(d: DatosInforme): Promise<void> {
  return new Promise((resolve) => {
    const marco = document.createElement('iframe')
    marco.setAttribute('aria-hidden', 'true')
    marco.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'
    marco.srcdoc = informeHtmlCompleto(d)
    marco.onload = () => {
      const ventana = marco.contentWindow
      if (!ventana) return resolve()
      // Chrome usa el título de la página como nombre sugerido del PDF.
      const tituloAnterior = document.title
      document.title = nombreArchivo(d)
      let listo = false
      const limpiar = () => {
        if (listo) return
        listo = true
        document.title = tituloAnterior
        marco.remove()
        resolve()
      }
      ventana.addEventListener('afterprint', () => window.setTimeout(limpiar, 0), { once: true })
      ventana.focus()
      ventana.print()
      // Por si el navegador no avisa al cerrar el diálogo de impresión.
      window.setTimeout(limpiar, 5 * 60 * 1000)
    }
    document.body.appendChild(marco)
  })
}

/* ----------------------------------------------------------------- Word */

export async function descargarWord(d: DatosInforme): Promise<void> {
  const {
    AlignmentType,
    BorderStyle,
    Document,
    Footer,
    Header,
    ImageRun,
    Packer,
    PageNumber,
    Paragraph,
    ShadingType,
    Table,
    TableCell,
    TableRow,
    TextRun,
    VerticalAlign,
    WidthType,
  } = await import('docx')

  const VERDE = '0E7C6B'
  const OSCURO = '0D2623'
  const GRIS = '55625F'
  const BORDE = 'C3D4D1'
  const FUENTE = 'Arial'
  const sinBorde = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }
  const sinBordes = { top: sinBorde, bottom: sinBorde, left: sinBorde, right: sinBorde }
  const borde = { style: BorderStyle.SINGLE, size: 4, color: BORDE }
  const bordes = { top: borde, bottom: borde, left: borde, right: borde }

  const texto = (t: string, o: { negrita?: boolean; tam?: number; color?: string } = {}) =>
    new TextRun({ text: t, bold: o.negrita, size: o.tam ?? 21, color: o.color, font: FUENTE })

  const imagen = (img: ImagenPng, maxAncho: number, maxAlto: number) => {
    const t = ajustar(img, maxAncho, maxAlto)
    return new ImageRun({ type: 'png', data: img.dataUrl, transformation: { width: t.ancho, height: t.alto } })
  }

  const titulo = (t: string) =>
    new Paragraph({
      spacing: { before: 280, after: 100 },
      keepNext: true,
      border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: BORDE, space: 2 } },
      children: [texto(t.toUpperCase(), { negrita: true, tam: 19, color: VERDE })],
    })

  const seccion = (t: string, contenido: string) => {
    const ps = parrafos(contenido)
    return ps.length
      ? [
          titulo(t),
          ...ps.map((p) => {
            const l = linea(p)
            return new Paragraph({
              alignment: AlignmentType.JUSTIFIED,
              spacing: { after: 100 },
              bullet: l.vineta ? { level: 0 } : undefined,
              children: l.etiqueta ? [texto(`${l.etiqueta}: `, { negrita: true }), texto(l.texto)] : [texto(l.texto)],
            })
          }),
        ]
      : []
  }

  const celda = (
    contenido: string,
    o: { negrita?: boolean; fondo?: string; ancho?: number; derecha?: boolean; columnas?: number; bordes?: boolean } = {},
  ) =>
    new TableCell({
      columnSpan: o.columnas,
      width: o.ancho ? { size: o.ancho, type: WidthType.PERCENTAGE } : undefined,
      borders: o.bordes === false ? sinBordes : bordes,
      shading: o.fondo ? { type: ShadingType.CLEAR, color: 'auto', fill: o.fondo } : undefined,
      margins: { top: 50, bottom: 50, left: 100, right: 100 },
      verticalAlign: VerticalAlign.CENTER,
      children: [
        new Paragraph({
          alignment: o.derecha ? AlignmentType.RIGHT : AlignmentType.LEFT,
          children: [texto(contenido, { negrita: o.negrita, tam: 19 })],
        }),
      ],
    })

  const lugar = lineasLugar(d.lugar)
  const atencion = datosAtencion(d)

  // Encabezado (se repite en cada página): logo, institución y folio.
  const encabezado = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: { ...sinBordes, insideHorizontal: sinBorde, insideVertical: sinBorde },
    rows: [
      new TableRow({
        children: [
          ...(d.logo
            ? [
                new TableCell({
                  width: { size: 20, type: WidthType.PERCENTAGE },
                  borders: sinBordes,
                  verticalAlign: VerticalAlign.CENTER,
                  children: [new Paragraph({ children: [imagen(d.logo, 140, 60)] })],
                }),
              ]
            : []),
          new TableCell({
            borders: sinBordes,
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Paragraph({ children: [texto(lugar.nombre, { negrita: true, tam: 26, color: OSCURO })] }),
              ...lugar.detalle.map((l) => new Paragraph({ children: [texto(l, { tam: 17, color: GRIS })] })),
            ],
          }),
          new TableCell({
            width: { size: 30, type: WidthType.PERCENTAGE },
            borders: sinBordes,
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [texto(`Folio ${d.folio}`, { negrita: true, tam: 19, color: OSCURO })],
              }),
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [texto(`${fecha(d.emitido)} · ${hora(d.emitido)}`, { tam: 17, color: GRIS })],
              }),
            ],
          }),
        ],
      }),
    ],
  })

  const ficha = (filas: [string, string][]) =>
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: { ...sinBordes, insideHorizontal: sinBorde, insideVertical: sinBorde },
      rows: filas.map(
        ([k, v]) =>
          new TableRow({
            children: [
              celda(k, { negrita: true, ancho: 30, bordes: false }),
              celda(v, { ancho: 70, bordes: false }),
            ],
          }),
      ),
    })

  const escalas = d.escalas.length
    ? [
        titulo('Escalas clínicas'),
        ...d.escalas.flatMap((t) => [
          new Paragraph({
            spacing: { before: 120, after: 60 },
            keepNext: true,
            children: [texto(t.titulo, { negrita: true, color: OSCURO })],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                tableHeader: true,
                children: [
                  celda('Parámetro', { negrita: true, fondo: 'E3F3F0', ancho: 40 }),
                  celda('Respuesta', { negrita: true, fondo: 'E3F3F0', ancho: 48 }),
                  celda('Puntos', { negrita: true, fondo: 'E3F3F0', ancho: 12, derecha: true }),
                ],
              }),
              ...t.filas.map(
                (f) =>
                  new TableRow({
                    cantSplit: true,
                    children: [
                      celda(f.parametro),
                      celda(f.valor),
                      celda(f.puntos === null ? '—' : String(f.puntos), { derecha: true }),
                    ],
                  }),
              ),
              new TableRow({
                children: [
                  celda(t.interpretacion, { negrita: true, fondo: 'F1F6F5', columnas: 2 }),
                  celda(t.total, { negrita: true, fondo: 'F1F6F5', derecha: true }),
                ],
              }),
            ],
          }),
        ]),
      ]
    : []

  const firma = [
    new Paragraph({ spacing: { before: 400 }, children: [] }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      keepNext: true,
      keepLines: true,
      children: d.firma ? [imagen(d.firma, 220, 70)] : [texto(' ')],
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      keepNext: true,
      children: [texto('______________________________', { color: GRIS })],
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      keepNext: true,
      children: [texto(`${d.perfil.nombre} ${d.perfil.apellidos}`, { negrita: true })],
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      keepNext: true,
      children: [
        texto(
          `${TITULO_PROFESIONAL[d.perfil.profesion as Profesion] ?? d.perfil.profesion}${d.perfil.especialidad ? ` · ${d.perfil.especialidad}` : ''}`,
          { tam: 19, color: GRIS },
        ),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      children: [texto(`RUT ${formatearRut(d.perfil.rut)}`, { tam: 19, color: GRIS })],
    }),
  ]

  const documento = new Document({
    creator: `${d.perfil.nombre} ${d.perfil.apellidos}`,
    title: nombreArchivo(d),
    styles: { default: { document: { run: { font: FUENTE, size: 21 } } } },
    sections: [
      {
        properties: {
          page: { margin: { top: 1300, bottom: 1100, left: 1000, right: 1000, header: 500, footer: 500 } },
        },
        headers: {
          default: new Header({
            children: [
              encabezado,
              new Paragraph({
                border: { bottom: { style: BorderStyle.SINGLE, size: 18, color: VERDE, space: 4 } },
                children: [],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                children: [
                  texto(`Folio ${d.folio} · Emitido el ${fecha(d.emitido)} a las ${hora(d.emitido)} · Página `, {
                    tam: 16,
                    color: GRIS,
                  }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, color: GRIS, font: FUENTE }),
                  texto(' de ', { tam: 16, color: GRIS }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: GRIS, font: FUENTE }),
                ],
              }),
            ],
          }),
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: 120, after: 160 },
            children: [texto('INFORME DE ATENCIÓN', { negrita: true, tam: 30, color: OSCURO })],
          }),
          titulo('Datos de la atención'),
          ficha(atencion),
          ...d.arriba.flatMap((x) => seccion(x.titulo, x.texto)),
          ...seccion('Motivo de consulta', d.motivo),
          ...d.secciones.flatMap((x) => seccion(x.titulo, x.texto)),
          ...escalas,
          ...seccion('Diagnóstico', d.diagnostico),
          ...firma,
        ],
      },
    ],
  })

  const blob = await Packer.toBlob(documento)
  const url = URL.createObjectURL(blob)
  const enlace = document.createElement('a')
  enlace.href = url
  enlace.download = `${nombreArchivo(d)}.docx`
  enlace.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Arma los datos del informe con lo registrado en la consulta. */
export function armarInforme(c: {
  perfil: Perfil
  lugar: Lugar | null
  logo: ImagenPng | null
  firma: ImagenPng | null
  motivo: string
  /** Secciones del formato, por id. */
  secciones: SeccionesInforme
  /** Transcripción del audio: va en el informe solo si aún no hay secciones llenas. */
  transcripcion: string
  tablas: TablaEscala[]
  diagnostico?: string
  /** Folio de la consulta: el mismo en cada descarga, para no duplicar el informe guardado. */
  folio?: string
  /** Informe ordenado con IA y revisado: reemplaza las secciones y el dictado original. */
  ia?: SeccionesIa | null
}): DatosInforme {
  const emitido = new Date()
  const ia = c.ia
  const conTexto = (claves: (keyof SeccionesIa)[]) =>
    ia ? claves.map((k) => ({ titulo: TITULOS_IA[k], texto: ia[k] })).filter((x) => x.texto.trim()) : []
  if (ia) {
    return {
      folio: c.folio ?? nuevoFolio(emitido),
      emitido,
      perfil: c.perfil,
      lugar: c.lugar,
      logo: c.logo,
      firma: c.perfil.profesion === 'medico' ? c.firma : null,
      motivo: ia.motivo,
      arriba: conTexto(['diagnostico', 'indicaciones', 'hallazgos']),
      secciones: conTexto(['examenFisico', 'examenes', 'antecedentes']),
      escalas: c.tablas.map(tablaParaInforme).filter((t): t is TablaInforme => t !== null),
      diagnostico: '',
    }
  }
  return {
    arriba: [],
    folio: c.folio ?? nuevoFolio(emitido),
    emitido,
    perfil: c.perfil,
    lugar: c.lugar,
    logo: c.logo,
    firma: c.perfil.profesion === 'medico' ? c.firma : null,
    motivo: c.motivo,
    secciones: (() => {
      const llenas = seccionesConTexto(c.secciones)
      if (llenas.length) return llenas
      return c.transcripcion.trim() ? [{ titulo: 'Transcripción', texto: c.transcripcion }] : []
    })(),
    escalas: c.tablas.map(tablaParaInforme).filter((t): t is TablaInforme => t !== null),
    diagnostico: c.diagnostico ?? '',
  }
}
