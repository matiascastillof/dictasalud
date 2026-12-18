import { ErrorProveedor } from '../errores.js';

/**
 * Lo común del informe estructurado, igual para todos los proveedores:
 * extraer el JSON de la respuesta, validarlo y reintentar una vez si sale mal
 * (en las pruebas, GPT-OSS 120B falló el formato 1 de 3 veces).
 *
 * - proveedor: el que entrega proveedores.informe() (Bedrock o Groq).
 * - sistema: prompt del sistema con las reglas y el esquema JSON del informe.
 * - texto: la transcripción.
 * - alUso({ entrada, salida }): opcional, se llama en cada intento con los tokens consumidos.
 * - validar(objeto): devuelve el informe validado o lanza (por ejemplo, un esquema zod .parse).
 */
export async function estructurarInforme(proveedor, { sistema, texto, validar = (o) => o, intentos = 2, maxTokens, alUso }) {
  let ultimo;
  for (let i = 0; i < intentos; i++) {
    const crudo = await proveedor.generar({ sistema, texto, maxTokens, alUso });
    try {
      return { informe: validar(extraerJson(crudo)), proveedor: proveedor.nombre, modelo: proveedor.modelo };
    } catch (err) {
      ultimo = err;
      console.error(JSON.stringify({ evento: 'informe_invalido', proveedor: proveedor.nombre, intento: i + 1 }));
    }
  }
  throw new ErrorProveedor('informe_invalido', { reintentable: false, causa: ultimo?.name });
}

/** Saca el objeto JSON de la respuesta: quita razonamientos <think> y cercas ```json. */
export function extraerJson(crudo) {
  if (typeof crudo !== 'string') throw new SyntaxError('respuesta vacía');
  let s = crudo.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const cerca = /```(?:json)?\s*([\s\S]*?)```/i.exec(s);
  if (cerca) s = cerca[1].trim();
  const desde = s.indexOf('{');
  const hasta = s.lastIndexOf('}');
  if (desde < 0 || hasta < desde) throw new SyntaxError('sin objeto JSON');
  const objeto = JSON.parse(s.slice(desde, hasta + 1));
  if (!objeto || typeof objeto !== 'object' || Array.isArray(objeto)) throw new SyntaxError('no es un objeto');
  return objeto;
}
