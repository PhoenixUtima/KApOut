param([string]$f, [string]$fmt = 'wav')
$f = (Resolve-Path $f).Path
$p = Start-Process 'C:\Program Files\Image-Line\FL Studio 2025\FL64.exe' -ArgumentList "/R /E$fmt `"$f`"" -PassThru
[void]$p.WaitForExit(600000); exit $p.ExitCode
