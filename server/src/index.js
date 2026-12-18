import { S3Client } from '@aws-sdk/client-s3';
import { TranscribeClient } from '@aws-sdk/client-transcribe';
import { SecretsManagerClient } from '@aws-sdk/client-secrets-manager';
import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';
import { NodeHttpHandler } from '@smithy/node-http-handler';
import { config } from './config.js';
import { crearVerificador } from './auth.js';
import { iniciarDb, cerrarDb } from './db.js';
import { crearApp } from './app.js';
import { crearEnviadorCorreo } from './correo.js';
import { crearProveedores } from './proveedores/index.js';

// Las credenciales de AWS vienen del rol de IAM del EC2: no hay claves en el código ni en archivos.
await iniciarDb();

// Tiempos de espera cortos: una llamada lenta a AWS no debe retener conexiones de la base.
const red = { requestHandler: new NodeHttpHandler({ connectionTimeout: 3000, requestTimeout: 8000 }), maxAttempts: 2 };
const s3 = new S3Client({ region: config.region });
const s3Audios = new S3Client({ region: config.region, ...red });

// Proveedores de transcripción e informe (Amazon Transcribe / Bedrock o Groq), elegidos por configuración.
const proveedores = crearProveedores({
  config,
  s3: s3Audios,
  transcribe: new TranscribeClient({ region: config.region, ...red }),
  bedrock: new BedrockRuntimeClient({ region: config.region }),
  secretos: new SecretsManagerClient({ region: config.region }),
});
console.log(`Transcripción con ${proveedores.activo}; informe con ${config.informe.proveedor}`);

const app = crearApp({
  verificarToken: crearVerificador(config.cognito),
  s3,
  bucketDocumentos: config.s3Documentos,
  proxies: config.proxies,
  admin: { correoAdmin: config.admin.correo, correoContacto: config.admin.correoContacto, finanzas: config.admin.finanzas },
  enviarCorreo: crearEnviadorCorreo({ region: config.region, remitente: config.correoRemitente }),
  informeIa: { proveedor: () => proveedores.informe(), cuotaDiaria: config.informe.cuotaDiaria },
  transcripcion: {
    s3: s3Audios,
    proveedores,
    bucket: config.transcripcion.bucketAudios,
    opciones: { ...config.transcripcion.opciones, informeAutomatico: config.informe.automatico },
  },
});

// Solo escucha en la máquina: Nginx es quien recibe el tráfico de internet.
const servidor = app.listen(config.port, '127.0.0.1', () => {
  console.log(`API de Dictasalud escuchando en http://127.0.0.1:${config.port}/api`);
});

async function apagar() {
  servidor.close();
  await cerrarDb();
  process.exit(0);
}
process.on('SIGTERM', apagar);
process.on('SIGINT', apagar);
