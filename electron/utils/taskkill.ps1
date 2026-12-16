$process = "electron.exe", "Rscript.exe", "Rterm.exe", "R.exe"

foreach ($proc in $process){
    taskkill /IM $proc /T /F
    Get-Process -Name $proc -ErrorAction SilentlyContinue | Stop-Process -Force

}

Remove-Item -Recurse -Force  $env:TEMP\electron-packager
