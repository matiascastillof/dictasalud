import { ESCALAS, formatearTotal, type Escala, type Interpretacion } from '../data/escalas'

export type FilaTabla = { parametro: string; valor: string; puntos: number | null }

export type TablaInforme = {
  id: string
  titulo: string
  filas: FilaTabla[]
  total: string
  interpretacion: string
}

export type ParametroExtra = { id: string; nombre: string; valor: string }

/** Tabla de escala dentro del informe, editable por el usuario. */
export type TablaEscala = {
  id: string
  escalaId: string
  /** Índice de la opción elegida en cada ítem, por id del ítem. */
  respuestas: Record<string, number>
  extras: ParametroExtra[]
}

export type ResultadoEscala = {
  escala: Escala
  total: number
  completos: number
  /** null mientras falten ítems por responder. */
  resultado: Interpretacion | null
}

export function calcularEscala(tabla: TablaEscala): ResultadoEscala | null {
  const escala = ESCALAS.find((e) => e.id === tabla.escalaId)
  if (!escala) return null
  const puntos: Record<string, number> = {}
  for (const item of escala.items) {
    const opcion = item.opciones[tabla.respuestas[item.id]]
    if (opcion) puntos[item.id] = opcion.puntos
  }
  const completos = Object.keys(puntos).length
  const total = Object.values(puntos).reduce((a, b) => a + b, 0)
  const resultado = completos === escala.items.length ? escala.interpretar(total, puntos) : null
  return { escala, total, completos, resultado }
}

/** Convierte la tabla editable en filas para copiar el informe. */
export function tablaParaInforme(tabla: TablaEscala): TablaInforme | null {
  const calculo = calcularEscala(tabla)
  if (!calculo) return null
  const { escala, total, completos, resultado } = calculo
  return {
    id: tabla.id,
    titulo: escala.nombre,
    filas: [
      ...escala.items.map((item) => {
        const opcion = item.opciones[tabla.respuestas[item.id]]
        return { parametro: item.nombre, valor: opcion?.texto ?? '—', puntos: opcion?.puntos ?? null }
      }),
      ...tabla.extras.map((x) => ({ parametro: x.nombre, valor: x.valor, puntos: null })),
    ],
    total: resultado ? formatearTotal(escala, total) : `${completos} de ${escala.items.length} respondidos`,
    interpretacion: resultado?.texto ?? 'Escala incompleta',
  }
}

export const escapar = (t: string) =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Informe en texto plano: para pegar en cualquier sistema. */
export function informeEnTexto(texto: string, tablas: TablaInforme[]): string {
  const partes = texto.trim() ? [texto.trim()] : []
  for (const t of tablas) {
    const filas = t.filas.map(
      (f) => `- ${f.parametro}: ${f.valor}${f.puntos === null ? '' : ` (${f.puntos})`}`,
    )
    partes.push([t.titulo.toUpperCase(), ...filas, `Puntaje: ${t.total} — ${t.interpretacion}`].join('\n'))
  }
  return partes.join('\n\n')
}

/** Informe en HTML: al pegar en Word o en una ficha clínica, las tablas se mantienen. */
export function informeEnHtml(texto: string, tablas: TablaInforme[]): string {
  const parrafos = texto
    .trim()
    .split(/\n+/)
    .filter(Boolean)
    .map((p) => `<p>${escapar(p)}</p>`)
  const celda = 'style="border:1px solid #999;padding:4px 8px;text-align:left"'
  const html = tablas.map(
    (t) =>
      `<table style="border-collapse:collapse;margin:12px 0">` +
      `<caption style="text-align:left;font-weight:bold;padding-bottom:4px">${escapar(t.titulo)}</caption>` +
      `<thead><tr><th ${celda}>Parámetro</th><th ${celda}>Respuesta</th><th ${celda}>Puntos</th></tr></thead>` +
      `<tbody>${t.filas
        .map(
          (f) =>
            `<tr><td ${celda}>${escapar(f.parametro)}</td><td ${celda}>${escapar(f.valor)}</td><td ${celda}>${f.puntos ?? '—'}</td></tr>`,
        )
        .join('')}</tbody>` +
      `<tfoot><tr><th ${celda} colspan="2">${escapar(t.interpretacion)}</th><th ${celda}>${escapar(t.total)}</th></tr></tfoot>` +
      `</table>`,
  )
  return [...parrafos, ...html].join('')
}
