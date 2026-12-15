#!/bin/bash
# Borra las fichas de la prueba de carga (y en cascada su consumo) como dictasalud_admin.
# La clave se lee del secreto que administra RDS y viaja por la entrada estándar de ssh:
# no queda en la línea de comandos, ni en archivos, ni en el historial.
set -euo pipefail
export PATH=$HOME/.local/bin:$PATH
ARN=$(aws secretsmanager list-secrets --region us-east-2 --query "SecretList[?starts_with(Name, 'rds!db')].ARN | [0]" --output text)
aws secretsmanager get-secret-value --region us-east-2 --secret-id "$ARN" --query SecretString --output text | jq -r .password |
  ssh t3 'read -r P; source <(grep -E "^DB_(HOST|NAME)=" /etc/dictasalud-api.env | sed "s/^/export /");
    PGPASSWORD="$P" psql "host=$DB_HOST dbname=$DB_NAME user=dictasalud_admin sslmode=verify-full sslrootcert=/etc/ssl/rds-global-bundle.pem" -v ON_ERROR_STOP=1 \
      -c "delete from public.profesionales where correo like '"'"'carga-%@prueba.invalid'"'"'" \
      -c "select count(*) as quedan_de_prueba from public.profesionales where correo like '"'"'carga-%'"'"'"'
