# AI Mock Interview System - Idempotent Dev Startup Script
# Checks ports 27017 (MongoDB), 8000 (FastAPI), and 5173 (React Vite) before launching
# so duplicate processes are never spawned.

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path

function Test-PortOpen($Port) {
    try {
        $client = New-Object System.Net.Sockets.TcpClient
        $iar = $client.BeginConnect("127.0.0.1", $Port, $null, $null)
        $wait = $iar.AsyncWaitHandle.WaitOne(500, $false)
        if ($wait -and $client.Connected) {
            $client.Close()
            return $true
        }
        $client.Close()
        return $false
    } catch {
        return $false
    }
}

$PythonExe = Join-Path $Root "ai-service\.venv\Scripts\python.exe"
$NodeExe = "C:\Program Files\nodejs\node.exe"
if (-not (Test-Path $NodeExe)) { $NodeExe = "node" }

if (-not (Test-PortOpen 27017)) {
    Write-Host "[1/3] Starting MongoDB on port 27017..."
    Start-Process -FilePath $PythonExe -ArgumentList "start_mongo.py" -WorkingDirectory (Join-Path $Root "ai-service")
    Start-Sleep -Seconds 3
} else {
    Write-Host "[1/3] MongoDB already running on port 27017."
}

if (-not (Test-PortOpen 8000)) {
    Write-Host "[2/3] Starting Python FastAPI Backend & AI Service on port 8000..."
    Start-Process -FilePath $PythonExe -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000" -WorkingDirectory (Join-Path $Root "ai-service")
    Start-Sleep -Seconds 2
} else {
    Write-Host "[2/3] Python FastAPI already running on port 8000."
}

if (-not (Test-PortOpen 5173)) {
    Write-Host "[3/3] Starting React Vite Frontend on port 5173..."
    Start-Process -FilePath $NodeExe -ArgumentList ".\node_modules\vite\bin\vite.js", "--port", "5173", "--host" -WorkingDirectory (Join-Path $Root "frontend")
    Start-Sleep -Seconds 2
} else {
    Write-Host "[3/3] React Vite already running on port 5173."
}

Write-Host ""
Write-Host "Health Checks:"
try { Invoke-RestMethod -Uri "http://localhost:8000/api/health" -TimeoutSec 5 | ConvertTo-Json -Compress } catch { Write-Warning "FastAPI health check failed" }
Write-Host "Frontend URL: http://localhost:5173"
