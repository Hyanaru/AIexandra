$ErrorActionPreference = "Stop"
$ProjectRoot = "C:\percorso\AIexandra"

if (-not (Test-Path (Join-Path $ProjectRoot "package.json"))) {
  Write-Host "A.I.exandra non e' in $ProjectRoot"
  Write-Host "Copia i file del progetto in quella cartella, poi rilancia questo script."
  exit 1
}

Set-Location $ProjectRoot
Write-Host "Cartella: $ProjectRoot"

if (-not (Test-Path ".env")) {
  if (-not (Test-Path ".env.example")) {
    Write-Host "Manca .env.example in $ProjectRoot"
    exit 1
  }
  $token = -join ((1..32) | ForEach-Object { "{0:x}" -f (Get-Random -Maximum 16) })
  $content = [System.IO.File]::ReadAllText((Join-Path $ProjectRoot ".env.example"))
  $content = [regex]::Replace($content, "(?m)^APP_TOKEN=.*$", "APP_TOKEN=$token")
  $utf8 = New-Object System.Text.UTF8Encoding $false
  [System.IO.File]::WriteAllText((Join-Path $ProjectRoot ".env"), $content.TrimEnd() + "`n", $utf8)
  Write-Host "Creato .env da .env.example"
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
  $existing = Get-NetFirewallRule -DisplayName "A.I.exandra 47821" -ErrorAction SilentlyContinue
  if (-not $existing) {
    New-NetFirewallRule -DisplayName "A.I.exandra 47821" -Direction Inbound -Protocol TCP -LocalPort 47821 -Action Allow | Out-Null
  }
} catch {
  Write-Host "Firewall non aggiornato. Se il telefono non si collega, apri la porta TCP 47821 come amministratore."
}

npm run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm start
