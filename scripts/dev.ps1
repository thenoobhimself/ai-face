# FACEConnect: one-command dev start (Windows PowerShell).
#
#   powershell -ExecutionPolicy Bypass -File scripts\dev.ps1
#
# 1. Checks the network path to the media server (DNS + RTMP port 1935).
# 2. Starts the AI service (ai-service, port 8000) and the web dev server (web, port 5173),
#    each in its own window (skipped if already running).
# 3. Waits for /ai/health, prints the stream state, opens /camera?debug=1.
param(
  [string]$StreamHost = 'faceview.duckdns.org',
  [string]$ServerIp = '51.20.108.254'
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$ai = Join-Path $root 'ai-service'
$web = Join-Path $root 'web'

function Test-Port([string]$HostName, [int]$Port) {
  try { (Test-NetConnection $HostName -Port $Port -WarningAction SilentlyContinue).TcpTestSucceeded } catch { $false }
}

function Wait-Http([string]$Url, [int]$Seconds) {
  $deadline = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $deadline) {
    try { return Invoke-RestMethod -Uri $Url -TimeoutSec 3 } catch { Start-Sleep -Seconds 2 }
  }
  return $null
}

Write-Host '== 1. Network' -ForegroundColor Cyan
$resolved = (Resolve-DnsName $StreamHost -Type A -ErrorAction SilentlyContinue | Where-Object IPAddress | Select-Object -First 1).IPAddress
if ($resolved -ne $ServerIp) {
  Write-Host "FAIL  $StreamHost resolves to '$resolved' (expected $ServerIp)." -ForegroundColor Red
  Write-Host '      This network blocks duckdns.org (Fortinet). Switch the PC to the phone 4G hotspot.' -ForegroundColor Red
} elseif (-not (Test-Port $StreamHost 1935)) {
  Write-Host "FAIL  port 1935 on $StreamHost is not reachable (firewall or server down)." -ForegroundColor Red
} else {
  Write-Host "OK    $StreamHost -> $resolved, port 1935 open"
}

Write-Host '== 2. Start services' -ForegroundColor Cyan
if (-not (Test-Path (Join-Path $ai '.venv\Scripts\python.exe'))) {
  throw 'ai-service\.venv is missing: see ai-service\README.md (Windows setup).'
}
if (-not (Test-Path (Join-Path $ai 'data\circle.json'))) {
  Write-Host 'WARN  ai-service\data\circle.json missing: nobody is enrolled, no name will appear.' -ForegroundColor Yellow
  Write-Host '      Enroll: cd ai-service; .venv\Scripts\python scripts\enroll_local.py --person-id p_demo_sami --webcam-photos 5' -ForegroundColor Yellow
}
if (Get-NetTCPConnection -LocalPort 8000 -State Listen -ErrorAction SilentlyContinue) {
  Write-Host 'skip  AI service already listening on 8000'
} else {
  Start-Process powershell -WorkingDirectory $ai -ArgumentList '-NoExit', '-Command', '$Host.UI.RawUI.WindowTitle = ''FACEConnect AI service''; .venv\Scripts\python -m app.main'
  Write-Host 'start AI service (new window)'
}
if (Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue) {
  Write-Host 'skip  web dev server already listening on 5173 (restart it if you changed web\.env)'
} else {
  Start-Process powershell -WorkingDirectory $web -ArgumentList '-NoExit', '-Command', '$Host.UI.RawUI.WindowTitle = ''FACEConnect web''; npm run dev'
  Write-Host 'start web dev server (new window)'
}

Write-Host '== 3. Health' -ForegroundColor Cyan
$health = Wait-Http 'http://localhost:8000/ai/health' 120
if ($null -eq $health) {
  Write-Host 'FAIL  http://localhost:8000/ai/health does not answer: read the AI service window.' -ForegroundColor Red
} else {
  $m = $health.media
  Write-Host ("OK    AI service: stream {0} ({1}, audio={2}), enrolled faces={3}, voices={4}" -f `
      $m.state, $m.source, $m.audio, $health.face.known, $health.voice.known)
  if ($m.state -ne 'live') {
    Write-Host '      Stream not live yet: start the live in DJI Mimo (the service retries on its own).' -ForegroundColor Yellow
  }
}
if ($null -eq (Wait-Http 'http://localhost:5173/' 60)) {
  Write-Host 'FAIL  http://localhost:5173 does not answer: read the web window.' -ForegroundColor Red
} else {
  Write-Host 'OK    web dev server'
}

$url = 'http://localhost:5173/camera?debug=1'
Write-Host ''
Write-Host "Open: $url   (demo account: demo@faceconnect.app / demo1234, then Demarrer)" -ForegroundColor Green
Write-Host 'AI health: http://localhost:8000/ai/health'
Start-Process $url
