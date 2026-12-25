set -euo pipefail
export APPWRITE_PROJECT_ID=6b2ebf4b00153a2d41f7
export APPWRITE_ENDPOINT=https://fra.cloud.appwrite.io/v1
read -rsp 'Appwrite server key (hidden): ' APPWRITE_API_KEY
echo
export APPWRITE_API_KEY
npm run appwrite:setup
unset APPWRITE_API_KEY
appwrite push settings
if ! appwrite functions get --function-id auereo-api --json; then
  appwrite functions create --function-id auereo-api --name AuereoAPI --runtime node-22 \
    --execute any --scopes databases.read tables.read rows.read rows.write \
    --entrypoint functions/auereo-api/src/main.js --commands 'npm ci'
fi
stage=$(mktemp -d ./auereo-deploy.XXXXXX)
cp -R functions package.json package-lock.json server.js "$stage/"
appwrite functions create-deployment --function-id auereo-api --code "$stage" \
  --entrypoint functions/auereo-api/src/main.js --commands 'npm ci' --activate true
echo "Copy the Function domain from Appwrite Console → Functions → AuereoAPI → Domains."
read -rp 'Function URL (https://…fra.appwrite.run): ' AUEREO_API_ORIGIN
AUEREO_API_ORIGIN=${AUEREO_API_ORIGIN%/}
[[ $AUEREO_API_ORIGIN =~ ^https://[a-z0-9-]+\.fra\.appwrite\.run$ ]] || exit 1
export AUEREO_API_ORIGIN
npm run build
if ! appwrite sites get --site-id auereo-web --json; then
  appwrite sites create --site-id auereo-web --name Auereo --framework other \
    --adapter static --build-runtime node-22 --output-directory .
fi
appwrite sites create-deployment --site-id auereo-web --code public --output-directory . --activate true
