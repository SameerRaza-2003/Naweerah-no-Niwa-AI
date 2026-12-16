# Starts Naweerah: the Python station and the website.
#   .\start.ps1          pretend Arduino (no board needed)
#   .\start.ps1 -Real    the real Arduino on COM3
#   add -Demo to the real one for a short 30 second rest between waterings
param([switch]$Real, [switch]$Demo, [string]$Port = 'COM3')
$root = $PSScriptRoot
$list = @("`"$root\python\api.py`"")
if ($Real) { $list += @('--port', $Port) } else { $list += '--fake' }
if ($Demo) { $list += '--demo' }
$station = Start-Process "$root\.venv\Scripts\python.exe" -ArgumentList $list -WorkingDirectory $root -PassThru -NoNewWindow
try {
  Set-Location "$root\web"
  if (-not (Test-Path node_modules)) { npm install }
  if (-not (Test-Path .next\BUILD_ID)) { npm run build }
  Write-Host "`nOpen http://localhost:3000 in your browser. Press Ctrl+C here to stop.`n" -ForegroundColor Magenta
  npm run start
} finally {
  Set-Location $root
  # venv python starts a child process, so stop the whole tree
  taskkill /PID $station.Id /T /F 2>$null | Out-Null
}
