# ============================================================================
# AduanExp — empacota o deploy de produção (padrão SaveInCloud/Jelastic)
# Gera build/AduanExp_DEPLOY.zip com: backend (dist) + frontend/dist + db + doc.
# node_modules NÃO vai no zip — instala no servidor (npm ci --omit=dev).
# Uso:  powershell -ExecutionPolicy Bypass -File scripts/package-deploy.ps1
# ============================================================================
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$stage = Join-Path $root 'build\stage'
$zip   = Join-Path $root 'build\AduanExp_DEPLOY.zip'

Write-Host '== build backend (tsc) ==' -ForegroundColor Cyan
npm --prefix "$root\backend" run build

Write-Host '== build frontend (vite) ==' -ForegroundColor Cyan
npm --prefix "$root\frontend" run build

Write-Host '== montando staging ==' -ForegroundColor Cyan
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Force -Path "$stage\backend","$stage\frontend","$stage\db" | Out-Null

# backend (sem node_modules / sem src / sem .env)
Copy-Item "$root\backend\dist"               "$stage\backend\dist" -Recurse
Copy-Item "$root\backend\scripts"            "$stage\backend\scripts" -Recurse
Copy-Item "$root\backend\package.json"       "$stage\backend\"
Copy-Item "$root\backend\package-lock.json"  "$stage\backend\" -ErrorAction SilentlyContinue
Copy-Item "$root\backend\tsconfig.json"      "$stage\backend\"
Copy-Item "$root\backend\ecosystem.config.js" "$stage\backend\"
Copy-Item "$root\backend\.env.example"       "$stage\backend\"
New-Item -ItemType Directory -Force -Path "$stage\backend\logs" | Out-Null

# frontend buildado
Copy-Item "$root\frontend\dist"              "$stage\frontend\dist" -Recurse

# DDL + doc de deploy
Copy-Item "$root\db\*.sql"                   "$stage\db\" -ErrorAction SilentlyContinue
Copy-Item "$root\docs\DEPLOY_PRODUCAO.md"    "$stage\" -ErrorAction SilentlyContinue

Write-Host '== zip ==' -ForegroundColor Cyan
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path "$stage\*" -DestinationPath $zip
Remove-Item $stage -Recurse -Force

Write-Host "OK -> $zip" -ForegroundColor Green
