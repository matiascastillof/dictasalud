# Lambda de transcripciones

Recibe de la cola `dictasalud-transcripciones` los eventos de fin de trabajo de Transcribe
(regla de EventBridge `dictasalud-transcribe-fin`), lee el JSON de resultado en S3 y guarda
el texto en `public.transcripciones` como `dictasalud_lambda` (autenticación IAM).

- Runtime: Node.js 22, en las subredes privadas con el SG `dictasalud-lambda` (sin NAT).
- Rol: `dictasalud-lambda-transcripciones`.
- Variables: `DB_HOST`, `DB_NAME=dictasalud`, `DB_USER=dictasalud_lambda`, `BUCKET=dictasalud-audios-977456087739`.
- Trigger SQS: lote 10, `ReportBatchItemFailures`. Timeout 60 s; la visibilidad de la cola ≥ 6 × timeout.
- Empaquetar: `npm ci --omit=dev`, descargar `global-bundle.pem` de RDS a esta carpeta y comprimir todo en un zip.

```bash
curl -fsSL -o global-bundle.pem https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem
npm ci --omit=dev && zip -r ../lambda-transcripciones.zip .
```
