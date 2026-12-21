# Puts the print helper in its own folder and starts it, now and whenever this user signs in to Windows. Needs Node.js.
# To remove it: delete "Bill print helper.vbs" from the Startup folder (Win+R, shell:startup) and restart.
$ErrorActionPreference = 'Stop'
$node = (Get-Command node).Source
$dir = Join-Path $HOME 'BillPrintHelper'
New-Item -ItemType Directory -Force $dir | Out-Null
Copy-Item (Join-Path $PSScriptRoot 'helper.mjs') $dir -Force
$start = Join-Path ([Environment]::GetFolderPath('Startup')) 'Bill print helper.vbs'
# 0 = no window
Set-Content $start "CreateObject(""WScript.Shell"").Run """"""$node"""" """"$dir\helper.mjs"""""", 0" -Encoding Unicode
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object CommandLine -like "*$dir\helper.mjs*" | ForEach-Object { Stop-Process -Id $_.ProcessId }
Start-Process wscript.exe "`"$start`""
Write-Host "Print helper installed: $start"
