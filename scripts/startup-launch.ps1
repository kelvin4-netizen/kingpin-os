$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$port = 4300

Set-Location $root
try { docker compose up -d | Out-Null } catch { }

$ready = $false
try { $ready = (Test-NetConnection 127.0.0.1 -Port $port -InformationLevel Quiet -WarningAction SilentlyContinue) } catch { }
if (-not $ready) {
  Start-Process -FilePath "npm.cmd" -ArgumentList "run", "start:production" -WorkingDirectory $root -WindowStyle Hidden
  for ($i = 0; $i -lt 90; $i++) {
    Start-Sleep -Seconds 2
    try { $ready = (Test-NetConnection 127.0.0.1 -Port $port -InformationLevel Quiet -WarningAction SilentlyContinue) } catch { }
    if ($ready) { break }
  }
}

if ($ready) {
  Start-Process "http://localhost:$port"
  $whatsapp = Get-StartApps | Where-Object { $_.Name -match "^WhatsApp$" } | Select-Object -First 1
  if ($whatsapp) {
    Start-Process -FilePath (Join-Path $env:SystemRoot "explorer.exe") -ArgumentList "shell:AppsFolder\$($whatsapp.AppID)"
  } else {
    Start-Process "https://web.whatsapp.com"
  }
}
