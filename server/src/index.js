import { S3Client } from '@aws-sdk/client-s3';
import { config } from './config.js';
import { crearVerificador } from './auth.js';
import { iniciarDb, cerrarDb } from './db.js';
import { crearApp } from './app.js';

// Las credenciales de AWS vienen del rol de IAM del EC2: no hay claves en el código ni en archivos.
await iniciarDb();

const app = crearApp({
  verificarToken: crearVerificador(config.cognito),
  s3: new S3Client({ region: config.region }),
  bucketDocumentos: config.s3Documentos,
  proxies: config.proxies,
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
