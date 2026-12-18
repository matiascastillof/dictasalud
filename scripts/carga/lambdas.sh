#!/bin/bash
# Prueba Lambda ↔ RDS sin Transcribe: crea N transcripciones "procesando" falsas de cuentas carga-*,
# sube un resultado falso a S3 por cada una y manda a la cola el evento de "COMPLETED".
# Uso: lambdas.sh N directorio_trabajo
set -euo pipefail
N=$1; D=$2; mkdir -p $D
BUCKET=dictasalud-audios-977456087739
COLA=https://sqs.us-east-2.amazonaws.com/977456087739/dictasalud-transcripciones
# 1. filas en RDS (como dictasalud_app), una por profesional de prueba (cuota en proceso = 2)
ssh t3 'bash -s' > $D/filas.txt <<REMOTO
set -e
source <(grep -E "^DB_(HOST|NAME|USER|SECRET_ID)=" /etc/dictasalud-api.env | sed "s/^/export /")
export PGPASSWORD=\$(aws secretsmanager get-secret-value --region us-east-2 --secret-id "\$DB_SECRET_ID" --query SecretString --output text | python3 -c "import sys,json;print(json.load(sys.stdin)['password'])")
psql "host=\$DB_HOST dbname=\$DB_NAME user=\$DB_USER sslmode=verify-full sslrootcert=/etc/ssl/rds-global-bundle.pem" -At -v ON_ERROR_STOP=1 <<'SQL'
with p as (select id from public.profesionales where correo like 'carga-%@prueba.invalid' order by correo limit $N),
     n as (select p.id as prof, gen_random_uuid() as id from p)
insert into public.transcripciones (id, profesional_id, clave_audio, content_type, tamano_bytes, estado, nombre_job, clave_resultado, iniciado_en)
select id, prof, 'audios/'||prof||'/'||id||'.mp3', 'audio/mpeg', 1024, 'procesando', 'dictasalud-'||id, 'transcripciones/'||prof||'/'||id||'.json', now() from n
returning profesional_id||' '||id;
SQL
REMOTO
echo "filas: $(wc -l < $D/filas.txt)"
# 2. resultado falso en S3 (texto de prueba, sin datos clínicos)
echo '{"results":{"transcripts":[{"transcript":"Texto de prueba de carga."}],"items":[{"end_time":"60.0"}]}}' > $D/resultado.json
cut -d' ' -f1,2 $D/filas.txt | xargs -P 16 -n 2 sh -c 'aws s3 cp --quiet '"$D"'/resultado.json "s3://'"$BUCKET"'/transcripciones/$0/$1.json"'
echo "resultados subidos"
# 3. eventos a la cola, en lotes de 10
python3 -I - $D/filas.txt $D/lotes <<'PY'
import sys,json,os
filas=[l.split() for l in open(sys.argv[1]) if len(l.split())==2]
os.makedirs(sys.argv[2],exist_ok=True)
for i in range(0,len(filas),10):
  lote=[{"Id":str(j),"MessageBody":json.dumps({"source":"aws.transcribe","detail-type":"Transcribe Job State Change","detail":{"TranscriptionJobName":"dictasalud-"+t,"TranscriptionJobStatus":"COMPLETED"}})} for j,(p,t) in enumerate(filas[i:i+10])]
  json.dump(lote,open(f"{sys.argv[2]}/{i:05d}.json","w"))
PY
date -u +%FT%TZ > $D/envio.txt
ls $D/lotes/*.json | xargs -P 16 -I{} aws sqs send-message-batch --queue-url $COLA --entries file://{} --query 'length(Failed || `[]`)' --output text | sort | uniq -c
echo "enviado $(cat $D/envio.txt)"
