// Configuración de la API, leída de variables de entorno.
// En el servidor vienen de /etc/dictasalud-api.env (ver deploy/).
// Ningún valor aquí es secreto: la contraseña de la base se lee de Secrets Manager.

function requerida(nombre) {
  const valor = process.env[nombre]?.trim();
  if (!valor) throw new Error(`Falta la variable de entorno ${nombre}`);
  return valor;
}

const PROCESO = (process.env.DICTASALUD_PROCESO ?? 'api').trim().toLowerCase();
const ES_WORKER = PROCESO === 'transcriptor';

export const config = {
  port: Number(process.env.PORT ?? 3001),
  region: process.env.AWS_REGION ?? 'us-east-2',

  cognito: {
    userPoolId: requerida('COGNITO_USER_POOL_ID'),
    clientId: requerida('COGNITO_CLIENT_ID'),
  },

  // Proceso que corre: 'api' (por defecto) o 'transcriptor' (Environment= del servicio dictasalud-transcriptor).
  proceso: PROCESO,

  db: {
    host: requerida('DB_HOST'),
    port: Number(process.env.DB_PORT ?? 5432),
    database: process.env.DB_NAME ?? 'dictasalud',
    // El worker usa su propio usuario (puede escribir el texto clínico; el de la API no). Se decide aquí,
    // al cargar la configuración: fijar DB_USER después de importar no sirve (db.js ya leyó este objeto).
    user: ES_WORKER ? (process.env.WORKER_DB_USER ?? 'dictasalud_worker') : (process.env.DB_USER ?? 'dictasalud_app'),
    // Nombre o ARN del secreto de Secrets Manager con {"password": "..."}
    secretId: ES_WORKER ? (process.env.WORKER_DB_SECRET_ID ?? 'dictasalud/db-worker') : requerida('DB_SECRET_ID'),
    // Certificado de AWS para verificar la conexión cifrada con RDS
    caPath: process.env.DB_CA_PATH ?? '/etc/ssl/rds-global-bundle.pem',
  },

  // Bucket privado para documentos que deben durar (firmas). No usar el de audios, que se borra a diario.
  s3Documentos: requerida('S3_BUCKET_DOCUMENTOS'),

  // Remitente de los avisos (identidad verificada en Amazon SES).
  correoRemitente: process.env.CORREO_REMITENTE ?? 'Dictasalud <no-reply@dictasalud.com>',

  // Transcripción con Amazon Transcribe (batch). El bucket de audios borra audios/ y transcripciones/
  // al día siguiente (deploy/s3-lifecycle-audios.json); el texto queda en RDS.
  transcripcion: {
    bucketAudios: requerida('S3_BUCKET_AUDIOS'),
    opciones: {
      cuotaDiaria: Number(process.env.TRANSCRIPCION_CUOTA_DIARIA ?? 60),
      cuotaConcurrente: Number(process.env.TRANSCRIPCION_CUOTA_CONCURRENTE ?? 2),
      idioma: process.env.TRANSCRIBE_IDIOMA ?? 'es-US',
      vocabulario: process.env.TRANSCRIBE_VOCABULARIO ?? 'dictasalud-medico',
    },
    // Motor de las transcripciones nuevas: aws (Amazon Transcribe) o groq (Whisper en Groq).
    // Volver atrás = cambiar esta variable y reiniciar la API y el worker. Ver src/proveedores/.
    proveedor: (process.env.TRANSCRIPCION_PROVEEDOR ?? 'aws').trim().toLowerCase(),
    // Si el motor activo falla definitivamente, reintentar con este (vacío = sin respaldo).
    respaldo: (process.env.TRANSCRIPCION_RESPALDO ?? '').trim().toLowerCase() || null,
  },

  // Informe estructurado con IA: bedrock (Haiku) o groq.
  informe: {
    proveedor: (process.env.INFORME_PROVEEDOR ?? 'bedrock').trim().toLowerCase(),
    bedrockModelo: process.env.BEDROCK_MODELO_INFORME?.trim() || null,
    // «Ordenar con IA» por día (hora de Chile) y profesional.
    cuotaDiaria: Number(process.env.IA_CUOTA_DIARIA ?? 60),
    // Informe ordenado automático al terminar cada audio subido (sql/011). INFORME_AUDIO=0 lo apaga.
    automatico: (process.env.INFORME_AUDIO ?? '1').trim() !== '0',
  },

  // Groq (EE. UU.). La API key va en Secrets Manager como {"api_key": "..."}, nunca en este archivo.
  groq: {
    secretId: process.env.GROQ_SECRET_ID ?? 'dictasalud/groq',
    modeloStt: process.env.GROQ_MODELO_STT ?? 'whisper-large-v3',
    modeloInforme: process.env.GROQ_MODELO_INFORME ?? 'qwen/qwen3.8-27b',
    // Trabajos en paralelo del worker (el plan gratis de Groq limita las peticiones por minuto).
    concurrencia: Number(process.env.GROQ_CONCURRENCIA ?? 2),
  },

  // Panel de administración. Solo entra esta cuenta (con el correo verificado en Cognito).
  admin: {
    correo: (process.env.ADMIN_CORREO ?? 'admin@dictasalud.com').trim().toLowerCase(),
    // Recibe el aviso cuando un profesional elimina su cuenta.
    correoContacto: process.env.CORREO_CONTACTO ?? 'contacto@dictasalud.com',
    // Supuestos para estimar ganancias y pérdidas (los mismos de la planilla de costos).
    finanzas: {
      dolar: Number(process.env.FINANZAS_DOLAR_CLP ?? 1026),
      costoFijoUsd: Number(process.env.FINANZAS_COSTO_FIJO_USD ?? 80),
      tarifaTranscribeUsdMin: Number(process.env.FINANZAS_TARIFA_TRANSCRIBE_USD_MIN ?? 0.006),
      // Whisper large v3 en Groq: 0,111 USD por hora (console.groq.com/docs/models, 2026-12).
      tarifaGroqUsdMin: Number(process.env.FINANZAS_TARIFA_GROQ_USD_MIN ?? 0.00185),
      iva: Number(process.env.FINANZAS_IVA ?? 0.19),
      comision: Number(process.env.FINANZAS_COMISION ?? 0.038),
    },
  },

  // Cantidad de proxies delante de la API: Cloudflare y Nginx.
  proxies: Number(process.env.TRUST_PROXY ?? 2),
};
