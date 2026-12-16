# Starts Naweerah: the Python station and the website.
#   .\start.ps1            uses the Arduino if it is plugged in, otherwise a pretend one
#   .\start.ps1 -Pretend   always the pretend one
#   .\start.ps1 -Demo      30 second rest between waterings instead of 10 minutes
#   .\start.ps1 -Build     rebuild the website first (after changing its code)
param([switch]$Pretend, [switch]$Demo, [switch]$Build, [string]$Port)
$root = $PSScriptRoot
$python = "$root\.venv\Scripts\python.exe"
if (-not (Test-Path "$root\web\sounds\voice\boot.mp3")) { & $python "$root\tools\get_voices.py" }
$list = @("`"$root\python\api.py`"")
if ($Pretend) { $list += '--fake' } elseif ($Port) { $list += @('--port', $Port) }
if ($Demo) { $list += '--demo' }
$station = Start-Process $python -ArgumentList $list -WorkingDirectory $root -PassThru -NoNewWindow
try {
  Set-Location "$root\web"
  if (-not (Test-Path node_modules)) { npm install }
  if ($Build -or -not (Test-Path .next\BUILD_ID)) { npm run build }
  Write-Host "`nOpen http://localhost:3000 in your browser. Press Ctrl+C here to stop.`n" -ForegroundColor Magenta
  npm run start
} finally {
  Set-Location $root
  # venv python starts a child process, so stop the whole tree
  taskkill /PID $station.Id /T /F 2>$null | Out-Null
}
