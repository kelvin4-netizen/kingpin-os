$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Push-Location $root
try {
  $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
  $backupDir = Join-Path $root 'backups'
  New-Item -ItemType Directory -Path $backupDir -Force | Out-Null
  $fileName = "kingpin-os-$stamp.dump"
  $containerPath = "/tmp/$fileName"
  $hostPath = Join-Path $backupDir $fileName

  & docker compose exec -T db sh -c 'pg_dump --format=custom --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f "$1"' sh $containerPath
  if ($LASTEXITCODE -ne 0) { throw 'Database export failed. Check that Docker and the database are running.' }

  & docker compose cp "db:$containerPath" $hostPath
  if ($LASTEXITCODE -ne 0) { throw 'Could not copy the database export to the backups folder.' }

  & docker compose exec -T db rm -f -- $containerPath | Out-Null
  $hashOutput = & certutil.exe -hashfile $hostPath SHA256
  if ($LASTEXITCODE -ne 0) { throw 'Backup created, but Windows could not calculate its SHA-256 checksum.' }
  $hashLine = $hashOutput | Select-String '^[0-9A-Fa-f]{64}$' | Select-Object -First 1
  if (-not $hashLine) { throw 'Backup created, but its SHA-256 checksum was not returned.' }
  $hash = $hashLine.Line.Trim()
  Write-Output "Backup saved: $hostPath"
  Write-Output "SHA-256: $hash"
  Write-Output 'Copy this file to a separate drive or trusted backup location.'
}
finally {
  if ($containerPath) { & docker compose exec -T db rm -f -- $containerPath 2>$null | Out-Null }
  Pop-Location
}