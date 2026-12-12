$ErrorActionPreference = "Stop"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$startup = [Environment]::GetFolderPath("Startup")
$shortcutPath = Join-Path $startup "KINGPIN OS.lnk"
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"
$shortcut.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$root\scripts\startup-launch.ps1`""
$shortcut.WorkingDirectory = $root
$shortcut.Description = "Start KINGPIN OS when you sign in"
$shortcut.Save()
Write-Output "KINGPIN OS will start when you next sign in to Windows."
