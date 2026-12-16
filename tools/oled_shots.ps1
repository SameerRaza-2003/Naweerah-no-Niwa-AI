# Saves a screenshot of every Naweerah face as hex lines: "<letter> <2048 hex digits>"
param([string]$Out, [string]$Port = 'COM3', [string]$Keys = 'abcdefghijklm', [int]$WaitMs = 2600)
$p = New-Object System.IO.Ports.SerialPort $Port, 9600
$p.ReadTimeout = 6000; $p.DtrEnable = $true; $p.Open()
Start-Sleep -Seconds 3
$rows = @()
try {
  foreach ($k in $Keys.ToCharArray()) {
    $p.DiscardInBuffer()
    $p.Write([string]$k); Start-Sleep -Milliseconds $WaitMs
    $p.Write('S')
    for ($i = 0; $i -lt 6; $i++) {
      $l = $p.ReadLine().Trim()
      if ($l -match 'SHOT,([0-9A-F]{2048})') { $rows += "$k $($Matches[1])"; break }
    }
  }
  $p.Write('R')
} finally { $p.Close() }
[System.IO.File]::WriteAllLines($Out, $rows)
"saved $($rows.Count) screenshots"
