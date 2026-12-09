$process = "electron.exe", "Rscript.exe", "Rterm.exe", "R.exe"

foreach ($proc in $process){
    taskkill /IM $proc /F
}

Remove-Item -Recurse -Force  $env:TEMP\electron-packager
