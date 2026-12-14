# Скачивает последнюю версию «Калорий» для Windows из GitHub Releases и запускает установщик.
# Запуск: powershell -ExecutionPolicy Bypass -File scripts\install-windows.ps1
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$release = Invoke-RestMethod 'https://api.github.com/repos/Zelinsky-Vladimir/kalorii/releases/latest'
$asset = $release.assets | Where-Object { $_.name -like 'Kalorii-Setup-*.exe' } | Select-Object -First 1
if (-not $asset) { throw "В релизе $($release.tag_name) нет установщика" }

$file = Join-Path $env:TEMP $asset.name
Write-Host "Скачиваю $($asset.name) ($([math]::Round($asset.size / 1MB)) МБ)..."
Invoke-WebRequest $asset.browser_download_url -OutFile $file

Write-Host 'Устанавливаю. После установки «Калории» откроются сами.'
Start-Process $file -Wait
Remove-Item $file -ErrorAction SilentlyContinue
Write-Host 'Готово: «Калории» есть на рабочем столе и в меню «Пуск».'
