$ErrorActionPreference = "SilentlyContinue"
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Set-Location $projectRoot

function Test-LocalPort([int]$port) {
  $client = [System.Net.Sockets.TcpClient]::new()
  try {
    $pending = $client.BeginConnect("127.0.0.1", $port, $null, $null)
    if (-not $pending.AsyncWaitHandle.WaitOne(800)) { return $false }
    $client.EndConnect($pending)
    return $client.Connected
  } catch {
    return $false
  } finally {
    $client.Dispose()
  }
}

for ($attempt = 0; $attempt -lt 60; $attempt++) {
  $apiReady = Test-LocalPort 4300
  $agentReady = Test-LocalPort 4100
  if ($apiReady -and $agentReady) { exit 0 }

  if (Test-LocalPort 55432) {
    $node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
    if (-not $node) { exit 1 }

    if ($apiReady) {
      & $node --env-file=.env apps/local-agent/dist/index.js
    } else {
      & $node --env-file=.env scripts/start-production.mjs
    }
    exit $LASTEXITCODE
  }
  Start-Sleep -Seconds 2
}

exit 1
