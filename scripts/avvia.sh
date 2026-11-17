#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ ! -f .env ]]; then
  token="$(openssl rand -hex 16)"
  cat > .env <<EOF
APP_TOKEN=${token}
OLLAMA_HOST=http://127.0.0.1:11434
OLLAMA_MODEL=qwen2.5:3b
OLLAMA_NUM_CTX=4096
PORT=47821
TZ=Europe/Rome
TELEGRAM_BOT_TOKEN=
TELEGRAM_ALLOWED_USER_IDS=
TELEGRAM_TRANSPORT=direct
WHATSAPP_NOTIFY_TO=
WHATSAPP_ALLOW_FROM=
OPENCLAW_BIN=openclaw
OPENCLAW_GATEWAY_TOKEN=
EOF
  echo "Creato .env"
  echo "Codice di accesso: ${token}"
fi

if [[ ! -d node_modules ]]; then
  npm install
fi

if command -v ollama >/dev/null 2>&1; then
  ollama pull qwen2.5:3b
else
  echo "Ollama non è nel PATH. Installalo da https://ollama.com e rilancia."
fi

npm run build
npm start
