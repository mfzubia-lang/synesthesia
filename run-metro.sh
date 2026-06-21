#!/usr/bin/env bash
# Mantiene Metro vivo: si se cae, lo reinicia. Sirve a través del dev-proxy + ngrok.
# Uso: NGROK_HOST=xxxx.ngrok-free.dev nohup bash run-metro.sh >/dev/null 2>&1 & disown
set -u
NG="${NGROK_HOST:?set NGROK_HOST (e.g. xxxx.ngrok-free.dev)}"
PORT="${METRO_PORT:-18676}"
cd /home/runner/workspace/artifacts/synesthesia
echo "$(date -u +%FT%TZ) run-metro arrancado host=$NG port=$PORT" >> /tmp/expo.log
while true; do
  CI=1 \
  EXPO_PACKAGER_PROXY_URL="https://$NG" \
  EXPO_PUBLIC_API_URL="https://$NG" \
  EXPO_PUBLIC_DOMAIN="$NG" \
  EXPO_PUBLIC_REPL_ID="${REPL_ID:-}" \
  REACT_NATIVE_PACKAGER_HOSTNAME="$NG" \
  pnpm exec expo start --port "$PORT" >> /tmp/expo.log 2>&1
  echo "$(date -u +%FT%TZ) metro salió ($?), reinicio en 3s" >> /tmp/expo.log
  sleep 3
done
