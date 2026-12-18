#!/bin/bash
# Borra todo lo creado por la prueba de carga: fichas en RDS (cascada a transcripciones y consumo),
# archivos en S3 de esos profesionales y las cuentas carga-NNNN@prueba.invalid de Cognito.
set -u
POOL=us-east-2_vyf7s67OU
BUCKET=dictasalud-audios-977456087739
USUARIOS=${1:?archivo con correos}

# 1. RDS (desde el EC2, con la contraseña del secreto dictasalud/db-app)
ssh t3 'bash -s' <<'REMOTO'
set -e
source <(grep -E "^DB_(HOST|NAME|USER|SECRET_ID)=" /etc/dictasalud-api.env | sed "s/^/export /")
export PGPASSWORD=$(aws secretsmanager get-secret-value --region us-east-2 --secret-id "$DB_SECRET_ID" --query SecretString --output text | python3 -c "import sys,json;print(json.load(sys.stdin)['password'])")
psql "host=$DB_HOST dbname=$DB_NAME user=$DB_USER sslmode=verify-full sslrootcert=/etc/ssl/rds-global-bundle.pem" -At -c "copy (select id from public.profesionales where correo like 'carga-%@prueba.invalid') to stdout" > /tmp/carga-ids.txt
echo "Fichas de prueba: $(wc -l < /tmp/carga-ids.txt)"
psql "host=$DB_HOST dbname=$DB_NAME user=$DB_USER sslmode=verify-full sslrootcert=/etc/ssl/rds-global-bundle.pem" -c "delete from public.profesionales where correo like 'carga-%@prueba.invalid'"
REMOTO
scp -q t3:/tmp/carga-ids.txt ./carga-ids.txt

# 2. S3: prefijos audios/<id>/ y transcripciones/<id>/
while read -r id; do
  [ -n "$id" ] || continue
  aws s3 rm "s3://$BUCKET/audios/$id/" --recursive --quiet
  aws s3 rm "s3://$BUCKET/transcripciones/$id/" --recursive --quiet
done < carga-ids.txt
ssh t3 'rm -f /tmp/carga-ids.txt'

# 3. Cognito
grep -E '^carga-[0-9]{4}@prueba\.invalid$' "$USUARIOS" | xargs -P 8 -I{} aws cognito-idp admin-delete-user --user-pool-id $POOL --username {} 2>&1 | grep -v UserNotFound
echo "Quedan en Cognito: $(aws cognito-idp list-users --user-pool-id $POOL --filter 'email ^= "carga-"' --query 'length(Users)')"
