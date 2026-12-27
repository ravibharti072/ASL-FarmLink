<#
.SYNOPSIS
    Resets the local Docker PostgreSQL and Redis volumes for ASL FarmLink.
.WARNING
    DESTRUCTIVE OPERATION — FOR LOCAL DEVELOPMENT ONLY.
    Never run this script against staging or production environments.
#>

Write-Host "WARNING: This will permanently delete all local PostgreSQL and Redis data in Docker volumes." -ForegroundColor Red
$confirmation = Read-Host "Type 'RESET-DEV-DB' to continue"

if ($confirmation -ne "RESET-DEV-DB") {
    Write-Host "Aborted. No data was modified." -ForegroundColor Yellow
    exit 1
}

docker compose down -v
if ($LASTEXITCODE -ne 0) {
    Write-Error "Failed to stop Docker Compose services."
    exit 1
}

docker compose up -d postgres redis
Write-Host "PostgreSQL and Redis restarted with clean volumes. Run Alembic migrations next:" -ForegroundColor Green
Write-Host "  docker compose exec backend alembic upgrade head"
