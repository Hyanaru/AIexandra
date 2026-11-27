$ErrorActionPreference = "Stop"
$hostsPath = Join-Path $env:SystemRoot "System32\drivers\etc\hosts"
$marker = "127.0.0.1 aiexandra.it"
$text = Get-Content -LiteralPath $hostsPath -Raw
if ($text -notmatch "(?m)^\s*127\.0\.0\.1\s+aiexandra\.it\b") {
  Add-Content -LiteralPath $hostsPath -Value "`r`n$marker"
}
ipconfig /flushdns | Out-Null
Write-Output "hosts-ok"
