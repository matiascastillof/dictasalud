import { S3Client } from '@aws-sdk/client-s3';
import { TranscribeClient } from '@aws-sdk/client-transcribe';
import { NodeHttpHandler } from '@smithy/node-http-handler';
import { config } from './config.js';
import { crearVerificador } from './auth.js';
import { iniciarDb, cerrarDb } from './db.js';
import { crearApp } from './app.js';
import { crearEnviadorCorreo } from './correo.js';

// Las credenciales de AWS vienen del rol de IAM del EC2: no hay claves en el código ni en archivos.
await iniciarDb();

// Tiempos de espera cortos: una llamada lenta a AWS no debe retener conexiones de la base.
const red = { requestHandler: new NodeHttpHandler({ connectionTimeout: 3000, requestTimeout: 8000 }), maxAttempts: 2 };
const s3 = new S3Client({ region: config.region });

const app = crearApp({
  verificarToken: crearVerificador(config.cognito),
  s3,
  bucketDocumentos: config.s3Documentos,
  proxies: config.proxies,
  admin: { correoAdmin: config.admin.correo, finanzas: config.admin.finanzas },
  enviarCorreo: crearEnviadorCorreo({ region: config.region, remitente: config.correoRemitente }),
  transcripcion: {
    s3: new S3Client({ region: config.region, ...red }),
    transcribe: new TranscribeClient({ region: config.region, ...red }),
    bucket: config.transcripcion.bucketAudios,
    opciones: config.transcripcion.opciones,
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
