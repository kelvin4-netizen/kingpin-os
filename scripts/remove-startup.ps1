$shortcutPath = Join-Path ([Environment]::GetFolderPath("Startup")) "KINGPIN OS.lnk"
if (Test-Path -LiteralPath $shortcutPath) {
  Remove-Item -LiteralPath $shortcutPath
  Write-Output "KINGPIN OS will no longer start automatically."
} else {
  Write-Output "KINGPIN OS startup is already disabled."
}
