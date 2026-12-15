// Variables mínimas para importar src/config.js en las pruebas (no se conecta a AWS).
for (const [k, v] of Object.entries({
  COGNITO_USER_POOL_ID: 'us-east-2_PRUEBA',
  COGNITO_CLIENT_ID: 'cliente-prueba',
  DB_HOST: 'localhost',
  DB_SECRET_ID: 'prueba',
  S3_BUCKET_DOCUMENTOS: 'docs-prueba',
  S3_BUCKET_AUDIOS: 'audios-prueba',
})) process.env[k] ??= v;
