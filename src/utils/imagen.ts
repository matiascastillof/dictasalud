/** Imagen lista para insertar en un informe (PDF o Word). */
export type ImagenPng = { dataUrl: string; ancho: number; alto: number }

function cargar(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('No se pudo leer la imagen'))
    img.src = url
  })
}

function aLienzo(img: HTMLImageElement, maxLado: number, ampliar = false): ImagenPng {
  const anchoOriginal = img.naturalWidth || img.width
  const altoOriginal = img.naturalHeight || img.height
  if (!anchoOriginal || !altoOriginal) throw new Error('Imagen sin tamaño')
  const escala = Math.min(ampliar ? Infinity : 1, maxLado / Math.max(anchoOriginal, altoOriginal))
  const ancho = Math.max(1, Math.round(anchoOriginal * escala))
  const alto = Math.max(1, Math.round(altoOriginal * escala))
  const lienzo = document.createElement('canvas')
  lienzo.width = ancho
  lienzo.height = alto
  const ctx = lienzo.getContext('2d')
  if (!ctx) throw new Error('Canvas no disponible')
  ctx.drawImage(img, 0, 0, ancho, alto)
  return { dataUrl: lienzo.toDataURL('image/png'), ancho, alto }
}

/**
 * Convierte cualquier imagen (PNG, JPG, WEBP, SVG…) a PNG, reducida para que su
 * lado mayor no pase de `maxLado` píxeles. Word solo acepta PNG/JPG, y así el
 * archivo queda liviano.
 */
export async function aPng(origen: Blob, maxLado = 600): Promise<ImagenPng> {
  // Los SVG son vectoriales: se dibujan a la resolución pedida aunque sean pequeños.
  const ampliar = origen.type === 'image/svg+xml'
  const url = URL.createObjectURL(origen)
  try {
    return aLienzo(await cargar(url), maxLado, ampliar)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Descarga una imagen del sitio (p. ej. /logos/minsal.svg) y la convierte a PNG. */
export async function pngDesdeUrl(url: string, maxLado = 600): Promise<ImagenPng> {
  const respuesta = await fetch(url)
  if (!respuesta.ok) throw new Error(`No se pudo descargar ${url}`)
  return aPng(await respuesta.blob(), maxLado)
}

const PALABRAS_MENORES = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'y', 'e', 'en', 'sa', 'spa', 'ltda'])

/** Iniciales para el emblema: "Clínica Indisa Maipú" → "CIM". */
export function iniciales(nombre: string): string {
  const palabras = nombre
    .replace(/[()[\].,_\-–]/g, ' ')
    .split(/\s+/)
    .filter((p) => p && !PALABRAS_MENORES.has(p.toLowerCase()) && /\p{L}/u.test(p))
  return palabras
    .slice(0, 3)
    .map((p) => p[0].toLocaleUpperCase('es-CL'))
    .join('')
}

/** Emblema con las iniciales del lugar, para cuando no hay logo conocido. */
export function emblema(nombre: string): ImagenPng {
  const lado = 240
  const lienzo = document.createElement('canvas')
  lienzo.width = lado
  lienzo.height = lado
  const ctx = lienzo.getContext('2d')
  if (!ctx) throw new Error('Canvas no disponible')
  ctx.fillStyle = '#0e7c6b'
  ctx.beginPath()
  ctx.roundRect(0, 0, lado, lado, 48)
  ctx.fill()
  // Cruz suave de fondo, como marca de salud.
  ctx.fillStyle = 'rgba(255, 255, 255, 0.12)'
  ctx.fillRect(lado * 0.4, lado * 0.14, lado * 0.2, lado * 0.72)
  ctx.fillRect(lado * 0.14, lado * 0.4, lado * 0.72, lado * 0.2)
  const texto = iniciales(nombre) || '+'
  ctx.fillStyle = '#ffffff'
  ctx.font = `700 ${texto.length >= 3 ? 84 : 104}px Arial, Helvetica, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(texto, lado / 2, lado / 2 + 4)
  return { dataUrl: lienzo.toDataURL('image/png'), ancho: lado, alto: lado }
}

/** Ajusta una imagen a una caja máxima, manteniendo la proporción. */
export function ajustar(img: ImagenPng, maxAncho: number, maxAlto: number) {
  const escala = Math.min(maxAncho / img.ancho, maxAlto / img.alto, 1)
  return { ancho: Math.round(img.ancho * escala), alto: Math.round(img.alto * escala) }
}
