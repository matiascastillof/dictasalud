# API de Dictasalud

API en Node.js que corre en el EC2, detrás de Nginx en `https://dictasalud.com/api`.

- Valida el **token de Cognito** que envía la web y usa su `sub` como id del profesional.
- Guarda los perfiles de los profesionales en **RDS (PostgreSQL)**.
- Guarda las firmas en un bucket **S3** privado.
- No tiene contraseñas ni claves en archivos: usa el **rol de IAM** del EC2 y **Secrets Manager**.

| Ruta | Sesión | Qué hace |
|---|---|---|
| `GET /api/salud` | No | Comprueba que la API y la base respondan |
| `GET /api/rut-disponible?rut=` | No | Indica si un RUT ya está registrado (máx. 20 por minuto por IP) |
| `GET /api/perfil` | Sí | Ficha del profesional (404 si no la ha creado) |
| `POST /api/perfil` | Sí | Crea la ficha |
| `GET/PUT/DELETE /api/firma` | Sí | Firma del profesional (PNG, JPG o WEBP, máx. 2 MB) |
| `GET /api/lugares` | Sí | Lugares de trabajo guardados (uno marcado como actual) |
| `POST /api/lugares` | Sí | Agrega un lugar `{ lugar }` y lo deja como actual (máx. 10) |
| `PUT /api/lugares/:id/actual` | Sí | Elige en qué lugar está atendiendo |
| `DELETE /api/lugares/:id` | Sí | Quita un lugar guardado |
| `POST /api/transcripciones` | Sí | Crea una transcripción y entrega la subida firmada a S3 (audio ≤ 100 MB) |
| `POST /api/transcripciones/:id/iniciar` | Sí | Verifica el audio subido e inicia la transcripción con el proveedor activo (Amazon Transcribe o Groq) |
| `GET /api/transcripciones` | Sí | Lista propia, paginada (`?limite=&cursor=`) |
| `GET /api/transcripciones/:id` | Sí | Detalle; trae el texto cuando está lista |
| `DELETE /api/transcripciones/:id` | Sí | Borra la transcripción y sus archivos |
| `POST /api/informes/estructurar` | Sí | «Ordenar con IA»: corrige y ordena el dictado con el modelo de `INFORME_PROVEEDOR` (máx. 30.000 caracteres, `IA_CUOTA_DIARIA` por día). No guarda el texto |

## Transcripción (Amazon Transcribe)

1. La web pide `POST /api/transcripciones` y sube el audio **directo a S3** con la subida firmada (2 min, clave, tipo y tamaño fijos).
2. `POST /iniciar` revisa que el archivo exista y sea audio de verdad (primeros bytes) e inicia el trabajo.
3. EventBridge (`dictasalud-transcribe-fin`) → SQS → **Lambda** (`lambda/transcripciones`) guarda el texto en RDS.
4. `src/tareas/barrer.js` (timer cada 15 min) expira subidas abandonadas y cierra trabajos atascados.

Cuotas por profesional: 60 transcripciones al día (hora de Chile, no se recupera borrando) y 2 en proceso a la vez.

Instalación adicional:
```bash
psql "host=... dbname=dictasalud user=dictasalud_admin sslmode=require" -f server/sql/002_transcripciones.sql
# Agregar a /etc/dictasalud-api.env las variables de transcripción (ver deploy/dictasalud-api.env.example)
sudo cp deploy/dictasalud-barrer.service deploy/dictasalud-barrer.timer /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now dictasalud-barrer.timer
aws s3api put-bucket-cors --bucket dictasalud-audios-977456087739 --cors-configuration file://deploy/s3-cors-audios.json
```
El rol del EC2 necesita además los permisos de `deploy/iam-politica.json` (audios y Transcribe). La Lambda se despliega según `lambda/transcripciones/README.md`.

## Proveedores intercambiables (Amazon Transcribe / Groq)

El motor de transcripción y el del informe se eligen por configuración (`src/proveedores/`):

| Variable | Valores | Qué cambia |
|---|---|---|
| `TRANSCRIPCION_PROVEEDOR` | `aws` (por defecto) · `groq` | Motor de las transcripciones **nuevas** |
| `TRANSCRIPCION_RESPALDO` | `aws` · vacío | Si Groq falla 3 veces, el audio pasa a Amazon Transcribe |
| `INFORME_PROVEEDOR` | `bedrock` (por defecto) · `groq` | Modelo del informe estructurado |
| `GROQ_MODELO_STT` / `GROQ_MODELO_INFORME` | `whisper-large-v3` / `qwen/qwen3.8-27b` | Modelos de Groq |

Cada transcripción guarda su `proveedor`: las que estaban en curso terminan con su motor aunque se cambie la variable.

**Cómo funciona con Groq.** `/iniciar` deja la fila en `procesando` con `proveedor = 'groq'`. El worker
`src/tareas/transcriptor.js` (servicio `dictasalud-transcriptor`) la toma, le pasa a Groq una URL de lectura
firmada de 5 minutos con el prompt de vocabulario (sacado de `infra/transcribe/vocabulario-medico.tsv`) y guarda
el texto. La Lambda no puede hacerlo porque corre en una VPC sin salida a internet. Reintenta 429/5xx con espera;
el barrido cierra lo que lleve más de 1 h.

**Activar Groq (una vez):**
```bash
# 1. Base: columnas nuevas y usuario del worker (como dictasalud_admin)
psql "host=... dbname=dictasalud user=dictasalud_admin sslmode=require" -c "create user dictasalud_worker with password '...'"
psql "host=... dbname=dictasalud user=dictasalud_admin sslmode=require" -f server/sql/007_proveedores.sql
# 2. Secretos (desde la notebook, con perfil de administrador)
aws secretsmanager create-secret --name dictasalud/db-worker --secret-string '{"password":"..."}'
aws secretsmanager create-secret --name dictasalud/groq --secret-string '{"api_key":"gsk_..."}'
aws iam put-role-policy --role-name dictasalud-app --policy-name dictasalud-api --policy-document file://server/deploy/iam-politica.json
# 3. Servidor: dependencias, variables y worker
cd ~/Dictamed && git pull && cd server && npm ci --omit=dev
sudo nano /etc/dictasalud-api.env      # TRANSCRIPCION_PROVEEDOR=groq, INFORME_PROVEEDOR=groq, resto en deploy/dictasalud-api.env.example
sudo cp deploy/dictasalud-transcriptor.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now dictasalud-transcriptor
sudo systemctl restart dictasalud-api
journalctl -u dictasalud-transcriptor -f   # debe decir "worker_iniciado"
```
En Groq: activar **Zero Data Retention** en Settings → Data Controls antes de mandar audios.

**Informe ordenado de los audios subidos (sql/011).** Al iniciar un audio, la API deja
`informe_estado = 'pendiente'`. Cuando la transcripción termina (Groq o Transcribe), el worker
`dictasalud-transcriptor` toma el texto en sus ratos libres, pide el informe a `INFORME_PROVEEDOR`
(mismo prompt, esquema y cuota `IA_CUOTA_DIARIA` que «Ordenar con IA») y lo guarda en la fila
(`listo`, `fallido` u `omitido`). La página lo muestra con «Ver informe ordenado». `INFORME_AUDIO=0` lo apaga.
Hay que ejecutar `server/sql/011_informe_audio.sql` como `dictasalud_admin` antes de publicar.

**Volver a AWS:** `TRANSCRIPCION_PROVEEDOR=aws` e `INFORME_PROVEEDOR=bedrock` en `/etc/dictasalud-api.env` y
`sudo systemctl restart dictasalud-api`. Deja el worker encendido hasta que no queden filas `procesando` de Groq.
La Lambda y EventBridge no cambian.

**Otro motor:** un archivo en `src/proveedores/transcripcion/` (o `informe/`) con el mismo contrato y una línea
en `src/proveedores/index.js`.

## Pruebas

```bash
npm test                                   # pruebas sin base de datos
TEST_DATABASE_URL=postgres://postgres@localhost:5432/dictasalud_test npm test   # todas
```
La base de pruebas debe existir y tener los roles `dictasalud_app`, `dictasalud_lambda` y `dictasalud_worker` (con login). Se borra en cada corrida.

## Instalación en el servidor (una sola vez)

Todo en la terminal del EC2 (Session Manager o EC2 Instance Connect), como `ec2-user`.

### 1. Base de datos

```bash
cd ~/Dictamed && git pull
# Contraseña del administrador, leída de Secrets Manager (ver la guía del chat)
psql "host=dictasalud-db.cdimy8kqkqjd.us-east-2.rds.amazonaws.com dbname=dictasalud user=dictasalud_admin sslmode=require" -f server/sql/001_esquema.sql
```

Luego ejecuta también los archivos siguientes de `server/sql/` en orden (`002_…`, `003_lugares_trabajo.sql`), con el mismo comando y su nombre después de `-f`.

Si todavía no existe el usuario `dictasalud_app`, créalo antes (su contraseña va en el secreto `dictasalud/db-app`).

### 2. Certificado de RDS y configuración

```bash
sudo curl -fsSL -o /etc/ssl/rds-global-bundle.pem https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem
sudo cp server/deploy/dictasalud-api.env.example /etc/dictasalud-api.env
sudo nano /etc/dictasalud-api.env   # completar los valores
```

### 3. Dependencias y servicio

```bash
cd ~/Dictamed/server && npm ci --omit=dev
sudo cp deploy/dictasalud-api.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now dictasalud-api
sudo systemctl status dictasalud-api      # debe decir "active (running)"
curl -s http://127.0.0.1:3001/api/salud   # {"ok":true}
```

Ver errores: `sudo journalctl -u dictasalud-api -n 50`

### 4. Nginx

Pegar `deploy/nginx-api.conf` dentro del bloque `listen 443` de `/etc/nginx/conf.d/dictasalud.conf`, y:

```bash
sudo nginx -t && sudo systemctl reload nginx
curl -s https://dictasalud.com/api/salud
```

## Permisos de AWS que necesita el rol del EC2

`deploy/iam-politica.json`: leer el secreto `dictasalud/db-app` y leer/escribir/borrar `firmas/*` en el bucket de documentos.

## Actualizar

```bash
cd ~/Dictamed && git pull && (cd server && npm ci --omit=dev) && sudo systemctl restart dictasalud-api
```
