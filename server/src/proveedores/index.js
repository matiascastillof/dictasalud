import { GetSecretValueCommand } from '@aws-sdk/client-secrets-manager';
import { crearProveedorAws } from './transcripcion/aws.js';
import { crearProveedorGroq } from './transcripcion/groq.js';
import { promptDesdeArchivo } from './transcripcion/vocabulario.js';
import { crearInformeBedrock, crearInformeGroq } from './informe/proveedores.js';

export const TRANSCRIPCION = ['aws', 'groq'];
export const INFORME = ['bedrock', 'groq'];

/**
 * Lee la API key de Groq de Secrets Manager (secreto con {"api_key": "..."}), con el rol del EC2.
 * Se guarda en memoria 15 minutos, así una rotación del secreto se toma sola.
 */
export function claveDesdeSecreto(secretos, secretId, vidaMs = 15 * 60_000) {
  let valor = null;
  let leidoEn = 0;
  return async () => {
    if (valor && Date.now() - leidoEn < vidaMs) return valor;
    const r = await secretos.send(new GetSecretValueCommand({ SecretId: secretId }));
    const clave = JSON.parse(r.SecretString ?? '{}').api_key;
    if (typeof clave !== 'string' || !clave) throw new Error(`El secreto ${secretId} no tiene la clave "api_key"`);
    valor = clave;
    leidoEn = Date.now();
    return valor;
  };
}

/**
 * Registro de proveedores. Elegir motor = cambiar una variable de entorno y reiniciar:
 *   TRANSCRIPCION_PROVEEDOR = aws | groq   (motor de las transcripciones nuevas)
 *   INFORME_PROVEEDOR      = bedrock | groq
 * Las transcripciones guardan su proveedor: las que ya estaban en curso terminan con su motor.
 * Para sumar otro motor: un archivo con el mismo contrato en transcripcion/ o informe/ y una línea aquí.
 */
export function crearProveedores({
  config,
  transcribe,
  s3,
  bedrock,
  secretos,
  obtenerClaveGroq = secretos ? claveDesdeSecreto(secretos, config.groq.secretId) : undefined,
  fetch,
  firmarLectura,
}) {
  const t = config.transcripcion;
  if (!TRANSCRIPCION.includes(t.proveedor)) throw new Error(`TRANSCRIPCION_PROVEEDOR no válido: ${t.proveedor}`);
  if (t.respaldo && !TRANSCRIPCION.includes(t.respaldo)) throw new Error(`TRANSCRIPCION_RESPALDO no válido: ${t.respaldo}`);
  if (!INFORME.includes(config.informe.proveedor)) throw new Error(`INFORME_PROVEEDOR no válido: ${config.informe.proveedor}`);

  const transcripcion = {
    aws: crearProveedorAws({ transcribe, bucket: t.bucketAudios, idioma: t.opciones.idioma, vocabulario: t.opciones.vocabulario }),
    groq: crearProveedorGroq({
      s3,
      bucket: t.bucketAudios,
      obtenerClave: obtenerClaveGroq,
      modelo: config.groq.modeloStt,
      prompt: config.groq.prompt ?? promptDesdeArchivo(),
      fetch,
      firmarLectura,
    }),
  };

  let informes = null;
  const crearInformes = () => ({
    bedrock: bedrock && config.informe.bedrockModelo ? crearInformeBedrock({ bedrock, modelo: config.informe.bedrockModelo }) : null,
    groq: crearInformeGroq({ obtenerClave: obtenerClaveGroq, modelo: config.groq.modeloInforme, fetch }),
  });

  return {
    /** Proveedor de transcripción por nombre (el de una fila) o el activo para las nuevas. */
    transcripcion(nombre = t.proveedor) {
      const p = transcripcion[nombre];
      if (!p) throw new Error(`Proveedor de transcripción desconocido: ${nombre}`);
      return p;
    },
    activo: t.proveedor,
    respaldo: t.respaldo && t.respaldo !== t.proveedor ? t.respaldo : null,
    /** Proveedor del informe configurado. */
    informe(nombre = config.informe.proveedor) {
      informes ??= crearInformes();
      const p = informes[nombre];
      if (!p) throw new Error(`Proveedor de informe no disponible: ${nombre} (¿falta BEDROCK_MODELO_INFORME?)`);
      return p;
    },
  };
}
