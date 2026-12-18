#!/bin/bash
# Activa el acceso con Google: Lambda de vinculación + publicación de la web.
# No reinicia nginx ni la API. Requiere `aws login` vigente y acceso `ssh t3`.
set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"
cd "$(dirname "$0")"
REPO="$(git rev-parse --show-toplevel)"
POOL=us-east-2_vyf7s67OU
CUENTA=977456087739
TMP="$(mktemp -d)"

echo "== 1. Crear el Lambda dictasalud-vincular-google"
zip -q "$TMP/vincular.zip" index.mjs
aws lambda create-function --function-name dictasalud-vincular-google --runtime nodejs22.x \
  --handler index.handler --role arn:aws:iam::$CUENTA:role/dictasalud-lambda-vincular-google \
  --zip-file "fileb://$TMP/vincular.zip" --timeout 5 --memory-size 128 \
  --description "Cognito PreSignUp: vincula Google a cuentas existentes por correo" \
  --query FunctionArn --output text
aws lambda wait function-active-v2 --function-name dictasalud-vincular-google
aws lambda add-permission --function-name dictasalud-vincular-google --statement-id cognito-presignup \
  --action lambda:InvokeFunction --principal cognito-idp.amazonaws.com \
  --source-arn arn:aws:cognito-idp:us-east-2:$CUENTA:userpool/$POOL --source-account $CUENTA >/dev/null

echo "== 2. Conectar el Lambda como Pre sign-up (conserva toda la configuración del pool)"
aws cognito-idp describe-user-pool --user-pool-id $POOL > "$TMP/pool.json"
python3 preparar-pool.py "$TMP/pool.json" \
  arn:aws:lambda:us-east-2:$CUENTA:function:dictasalud-vincular-google "$TMP/update.json"
aws cognito-idp update-user-pool --cli-input-json "file://$TMP/update.json"
aws cognito-idp describe-user-pool --user-pool-id $POOL --query 'UserPool.[LambdaConfig,MfaConfiguration,DeletionProtection]'

echo "== 3. Compilar la web con el dominio de Cognito"
cd "$REPO"
mkdir -p "$TMP/src" && git archive claude/project-thread-vq1rut | tar -x -C "$TMP/src"
ln -s "$REPO/node_modules" "$TMP/src/node_modules"
( cd "$TMP/src" && VITE_COGNITO_USER_POOL_ID=$POOL VITE_COGNITO_CLIENT_ID=4aq6474ds96rl9ls45q1fsqg88 \
  VITE_COGNITO_DOMAIN=dictasalud.auth.us-east-2.amazoncognito.com npx vite build --outDir "$TMP/dist" >/dev/null )
grep -rq "dictasalud.auth.us-east-2" "$TMP/dist/assets"

echo "== 4. Publicar (primero los assets nuevos, al final index.html; sin reinicios)"
ssh t3 'rm -rf ~/web-nueva && mkdir ~/web-nueva'
scp -q -r "$TMP/dist/." t3:web-nueva/
ssh t3 'sudo cp -r ~/web-nueva/assets/. /var/www/dictasalud/assets/ && sudo cp -r ~/web-nueva/logos/. /var/www/dictasalud/logos/ \
  && sudo cp ~/web-nueva/favicon.svg ~/web-nueva/icons.svg /var/www/dictasalud/ \
  && sudo cp ~/web-nueva/index.html /var/www/dictasalud/index.html'
# Para que ~/desplegar.sh futuros también incluyan Google:
ssh t3 'grep -q "^VITE_COGNITO_DOMAIN=" ~/Dictamed/.env.local || echo "VITE_COGNITO_DOMAIN=dictasalud.auth.us-east-2.amazoncognito.com" >> ~/Dictamed/.env.local'
curl -s https://dictasalud.com/ | grep -o 'assets/index-[^"]*\.js'
echo "Listo."
