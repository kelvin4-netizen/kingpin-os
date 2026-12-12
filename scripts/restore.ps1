param(
  [Parameter(Mandatory = $true, Position = 0)]
  [string]$Path
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$backup = (Resolve-Path -LiteralPath $Path).Path
if ([IO.Path]::GetExtension($backup) -ne '.dump') { throw 'Choose a KINGPIN .dump backup created by npm run backup.' }

Write-Warning 'This replaces the current KINGPIN database contents with the selected backup.'
if ((Read-Host 'Type RESTORE to continue') -cne 'RESTORE') { throw 'Restore cancelled.' }

Push-Location $root
$containerPath = '/tmp/kingpin-os-restore.dump'
try {
  & docker compose cp $backup "db:$containerPath"
  if ($LASTEXITCODE -ne 0) { throw 'Could not copy the backup into the database container.' }

  & docker compose exec -T db sh -c 'pg_restore --clean --if-exists --no-owner --no-acl --exit-on-error -U "$POSTGRES_USER" -d "$POSTGRES_DB" "$1"' sh $containerPath
  if ($LASTEXITCODE -ne 0) { throw 'Restore failed. Keep the original backup and review the database before retrying.' }

  Write-Output 'Database restore completed.'
}
finally {
  & docker compose exec -T db rm -f -- $containerPath 2>$null | Out-Null
  Pop-Location
}