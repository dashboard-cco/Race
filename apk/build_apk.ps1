# Gera o APK do Race: copia a pagina do jogo (../index.html e ../js) para dentro do app,
# compila com o Flutter e salva em ../dist/Race.apk.
# Uso: powershell -ExecutionPolicy Bypass -File apk\build_apk.ps1
#
# O caminho do projeto tem acento (Digitacao) e o compilador do Dart nao le esse caminho,
# entao a compilacao roda por uma unidade virtual "subst" (R:), como no app_financas.
param([string]$Drive = 'R')
$ErrorActionPreference = 'Stop'

$app = $PSScriptRoot
$root = Split-Path $app -Parent
$dev = 'E:\Claude\Utilidades\Dev'
$env:JAVA_HOME = "$dev\jdk21"
$env:Path = "$dev\jdk21\bin;$dev\flutter\bin;$env:Path"

# 1. Copia a pagina (assets/web e so uma copia; a fonte fica na raiz do projeto)
$web = Join-Path $app 'assets\web'
$webJs = Join-Path $web 'js'
New-Item -ItemType Directory -Force $webJs | Out-Null
Get-ChildItem $web -File -Recurse | Remove-Item -Force
Copy-Item (Join-Path $root 'index.html') $web
Copy-Item (Join-Path $root 'js\*.js') $webJs

# 2. Compila pela unidade virtual (celulares de 64 e 32 bits)
$mapped = $false
if (-not (Test-Path "$($Drive):\pubspec.yaml")) {
  if (Test-Path "$($Drive):\") { throw "A unidade $($Drive): ja esta em uso. Rode com -Drive <outra letra>." }
  subst "$($Drive):" $app
  $mapped = $true
}
Push-Location "$($Drive):\"
try {
  flutter build apk --release --target-platform android-arm64,android-arm
  if ($LASTEXITCODE -ne 0) { throw "flutter build apk falhou (codigo $LASTEXITCODE)" }
} finally {
  Pop-Location
  if ($mapped) { subst "$($Drive):" /D }
}

# 3. Salva o resultado
$dist = Join-Path $root 'dist'
New-Item -ItemType Directory -Force $dist | Out-Null
$out = Join-Path $dist 'Race.apk'
Copy-Item (Join-Path $app 'build\app\outputs\flutter-apk\app-release.apk') $out -Force
$mb = [math]::Round((Get-Item $out).Length / 1MB, 1)
Write-Host "APK pronto: $out ($mb MB)"
