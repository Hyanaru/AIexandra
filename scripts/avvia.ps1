$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

if (-not (Test-Path ".env")) {
  $token = -join ((1..32) | ForEach-Object { "{0:x}" -f (Get-Random -Maximum 16) })
  $content = @"
APP_TOKEN=$token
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
"@
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText((Join-Path (Get-Location) ".env"), $content.Trim() + "`n", $utf8)
  Write-Host "Creato .env"
  Write-Host "Codice di accesso: $token"
}

if (-not (Test-Path "node_modules")) {
  npm install
}

if (Get-Command ollama -ErrorAction SilentlyContinue) {
  ollama pull qwen2.5:3b
} else {
  Write-Host "Ollama non e' nel PATH. Installalo da https://ollama.com e rilancia questo script."
}

try {
  $existing = Get-NetFirewallRule -DisplayName "Casa Qwen 47821" -ErrorAction SilentlyContinue
  if (-not $existing) {
    New-NetFirewallRule -DisplayName "Casa Qwen 47821" -Direction Inbound -Protocol TCP -LocalPort 47821 -Action Allow | Out-Null
  }
} catch {
  Write-Host "Firewall non aggiornato. Se il telefono non si collega, apri la porta TCP 47821 come amministratore."
}

npm run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm start
