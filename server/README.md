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
| `POST /api/transcripciones/:id/iniciar` | Sí | Verifica el audio subido e inicia Amazon Transcribe (es-US + vocabulario) |
| `GET /api/transcripciones` | Sí | Lista propia, paginada (`?limite=&cursor=`) |
| `GET /api/transcripciones/:id` | Sí | Detalle; trae el texto cuando está lista |
| `DELETE /api/transcripciones/:id` | Sí | Borra la transcripción y sus archivos |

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

## Pruebas

```bash
npm test                                   # pruebas sin base de datos
TEST_DATABASE_URL=postgres://postgres@localhost:5432/dictasalud_test npm test   # todas
```
La base de pruebas debe existir y tener los roles `dictasalud_app` y `dictasalud_lambda` (con login). Se borra en cada corrida.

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
