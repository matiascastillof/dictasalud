// Ronda 2, camino AWS: los mismos audios por Transcribe (es-US + vocabulario dictasalud-medico)
// y la estructuración con Claude Haiku 4.5 en Bedrock. Requiere `aws login` antes.
// Uso: node aws.mjs   (desde esta carpeta)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { SISTEMA, ESQUEMA } from './comun.mjs';
const reqServer = createRequire(new URL('../../../../server/package.json', import.meta.url));
const reqIA = createRequire(new URL('../../package.json', import.meta.url));
const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = reqServer('@aws-sdk/client-s3');
const { TranscribeClient, StartTranscriptionJobCommand, GetTranscriptionJobCommand, DeleteTranscriptionJobCommand } = reqServer('@aws-sdk/client-transcribe');
const { AnthropicBedrock } = reqIA('bedrock-sdk-v0');

const REGION = 'us-east-2', BUCKET = 'dictasalud-audios-977456087739', PREF = 'pruebas-groq-ronda2';
const s3 = new S3Client({ region: REGION }), tr = new TranscribeClient({ region: REGION });
const claude = new AnthropicBedrock({ awsRegion: REGION });
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync('salidas-aws', { recursive: true });
const ids = fs.readdirSync('mezclas').filter((f) => f.endsWith('.ogg')).map((f) => f.slice(0, -4)).sort()
  .filter((id) => !fs.existsSync(`salidas-aws/${id}.json`));
const sufijo = Date.now().toString(36);

// 1) subir y lanzar todos los trabajos (Transcribe procesa hasta 250 a la vez)
const t0 = {};
for (const id of ids) {
  await s3.send(new PutObjectCommand({ Bucket: BUCKET, Key: `${PREF}/${id}.ogg`, Body: fs.readFileSync(`mezclas/${id}.ogg`), ContentType: 'audio/ogg' }));
  await tr.send(new StartTranscriptionJobCommand({
    TranscriptionJobName: `prueba-${id}-${sufijo}`, LanguageCode: 'es-US', MediaFormat: 'ogg',
    Media: { MediaFileUri: `s3://${BUCKET}/${PREF}/${id}.ogg` }, OutputBucketName: BUCKET, OutputKey: `${PREF}/${id}.json`,
    Settings: { VocabularyName: 'dictasalud-medico' } }));
  t0[id] = Date.now(); console.log('lanzado', id);
}
// 2) esperar, leer el texto y estructurar con Haiku 4.5
const pendientes = new Set(ids);
while (pendientes.size) {
  await dormir(10000);
  for (const id of [...pendientes]) {
    const job = (await tr.send(new GetTranscriptionJobCommand({ TranscriptionJobName: `prueba-${id}-${sufijo}` }))).TranscriptionJob;
    if (job.TranscriptionJobStatus === 'IN_PROGRESS' || job.TranscriptionJobStatus === 'QUEUED') continue;
    pendientes.delete(id);
    if (job.TranscriptionJobStatus !== 'COMPLETED') { console.error(id, job.TranscriptionJobStatus, job.FailureReason); continue; }
    const seg = (Date.now() - t0[id]) / 1000;
    const out = JSON.parse(await (await s3.send(new GetObjectCommand({ Bucket: BUCKET, Key: `${PREF}/${id}.json` }))).Body.transformToString());
    const texto = out.results.transcripts[0].transcript.trim();
    const i0 = Date.now();
    const resp = await claude.messages.create({ model: 'us.anthropic.claude-haiku-4-5-20251001-v1:0', max_tokens: 16000, system: SISTEMA,
      output_config: { format: { type: 'json_schema', schema: ESQUEMA } },
      messages: [{ role: 'user', content: `<transcripcion>\n${texto}\n</transcripcion>` }] });
    const informe = JSON.parse(resp.content.find((b) => b.type === 'text').text);
    fs.writeFileSync(`salidas-aws/${id}.json`, JSON.stringify({ id, s_transcribe: seg, texto, ms_informe: Date.now() - i0,
      uso: { prompt_tokens: resp.usage.input_tokens, completion_tokens: resp.usage.output_tokens }, informe }, null, 1));
    console.log('listo', id, `transcribe ${seg.toFixed(0)} s`, `haiku ${((Date.now() - i0) / 1000).toFixed(1)} s`);
    await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: `${PREF}/${id}.ogg` }));
    await s3.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: `${PREF}/${id}.json` }));
    await tr.send(new DeleteTranscriptionJobCommand({ TranscriptionJobName: `prueba-${id}-${sufijo}` }));
  }
}
console.log('Terminado. Resultados en salidas-aws/');
