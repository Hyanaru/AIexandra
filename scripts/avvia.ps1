$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
if (-not $ProjectRoot) {
  Write-Host "Lancia questo script con il percorso completo del file."
  exit 1
}

if (-not (Test-Path (Join-Path $ProjectRoot "package.json"))) {
  Write-Host "A.I.exandra non e' in $ProjectRoot"
  Write-Host "Copia i file del progetto in quella cartella, poi rilancia questo script."
  exit 1
}

Set-Location $ProjectRoot
Write-Host "Cartella: $ProjectRoot"

$ollamaDirs = @(
  (Join-Path $env:LOCALAPPDATA "Programs\Ollama"),
  (Join-Path $env:ProgramFiles "Ollama")
)
foreach ($dir in $ollamaDirs) {
  $exe = Join-Path $dir "ollama.exe"
  if (Test-Path $exe) {
    $env:Path = "$dir;$env:Path"
    break
  }
}

function Test-NodeVersionOk {
  if (-not (Get-Command node -ErrorAction SilentlyContinue)) { return $false }
  $parts = ((node -v) -replace "^v", "").Split(".")
  $major = [int]$parts[0]
  $minor = [int]$parts[1]
  return ($major -gt 22) -or ($major -eq 22 -and $minor -ge 13) -or ($major -eq 20 -and $minor -ge 19)
}

$portableNode = Join-Path $env:LOCALAPPDATA "Programs\node-v22"
if (-not (Test-NodeVersionOk) -and (Test-Path (Join-Path $portableNode "node.exe"))) {
  $env:Path = "$portableNode;$env:Path"
}

if (-not (Test-NodeVersionOk)) {
  $current = if (Get-Command node -ErrorAction SilentlyContinue) { node -v } else { "nessuna" }
  Write-Host "Serve Node.js 22.13 o successivo. Versione attuale: $current"
  Write-Host "Installalo da https://nodejs.org/ e riapri PowerShell, poi rilancia questo script."
  exit 1
}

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

$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = New-Object Security.Principal.WindowsPrincipal($identity)
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  Write-Host "Firewall non aggiornato. Se il telefono non si collega, rilancia questo script da PowerShell come amministratore."
  Write-Host "Per http://aiexandra.it sul PC serve una riga nel file hosts. Rilancia questo script come amministratore."
} else {
  $hostsPath = Join-Path $env:SystemRoot "System32\drivers\etc\hosts"
  $marker = "127.0.0.1 aiexandra.it"
  $hostsText = Get-Content -LiteralPath $hostsPath -Raw -ErrorAction SilentlyContinue
  if ($hostsText -notmatch "(?m)^\s*127\.0\.0\.1\s+aiexandra\.it\s*(#.*)?$") {
    Add-Content -LiteralPath $hostsPath -Value "`r`n$marker"
    Write-Host "Nome locale: http://aiexandra.it"
  }
  try {
    $existing = Get-NetFirewallRule -DisplayName "A.I.exandra 47821" -ErrorAction Stop
  } catch {
    $existing = $null
  }
  if (-not $existing) {
    try {
      New-NetFirewallRule -DisplayName "A.I.exandra 47821" -Direction Inbound -Protocol TCP -LocalPort 47821 -Action Allow -ErrorAction Stop | Out-Null
    } catch {
      Write-Host "Firewall non aggiornato. Se il telefono non si collega, apri la porta TCP 47821 come amministratore."
    }
  }
}

npm run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm start
