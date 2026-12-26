#requires -Version 5.1
[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 2.0

# Run this script while the current directory is the matsui-support-agent project root.
$ProjectRoot = (Get-Location).Path
$DatabaseFolder = $PSScriptRoot
$DatabaseName = 'matsui_support'
$DbHost = 'localhost'
$DbPort = '5432'
$DbUser = 'postgres'
$PgBin = 'C:\Program Files\PostgreSQL\18\bin'
$Psql = Join-Path $PgBin 'psql.exe'
$PgRestore = Join-Path $PgBin 'pg_restore.exe'
$BackupPath = Join-Path $ProjectRoot 'backups\matsui_support_before_v3.dump'
$SchemaPath = Join-Path $DatabaseFolder 'schema.sql'
$SeedPath = Join-Path $DatabaseFolder 'seed-v3.sql'
$VerifyPath = Join-Path $DatabaseFolder 'verify-v3.sql'
$AppDatabaseFolder = Join-Path $ProjectRoot 'src\database'

foreach ($path in @($Psql, $PgRestore, $BackupPath, $SchemaPath, $SeedPath, $VerifyPath, $AppDatabaseFolder)) {
    if (-not (Test-Path $path)) { throw "Required path not found: $path" }
}

$backupItem = Get-Item $BackupPath
if ($backupItem.Length -lt 1024) { throw "Backup file is unexpectedly small: $($backupItem.Length) bytes" }

# Verify the backup archive immediately before any destructive action.
$archiveListing = & $PgRestore -l $BackupPath
$archiveExitCode = $LASTEXITCODE
if ($archiveExitCode -ne 0) { throw 'The existing database backup failed pg_restore archive validation. STOP.' }
$archiveText = $archiveListing -join "`n"
if ($archiveText -notmatch 'dbname:\s*matsui_support') {
    throw 'The backup archive does not identify matsui_support. STOP.'
}

$service = Get-Service -Name 'postgresql-x64-18' -ErrorAction SilentlyContinue
if (-not $service -or $service.Status -ne 'Running') {
    throw 'PostgreSQL 18 service postgresql-x64-18 is not running. Start it and rerun.'
}

function Invoke-Psql {
    param(
        [Parameter(Mandatory = $true)][string]$Database,
        [Parameter(Mandatory = $true)][string[]]$Arguments
    )
    $psqlArguments = @(
        '-X', '-h', $DbHost, '-p', $DbPort, '-U', $DbUser,
        '-d', $Database, '-v', 'ON_ERROR_STOP=1'
    ) + $Arguments
    & $Psql @psqlArguments
    $exitCode = $LASTEXITCODE
    if ($exitCode -ne 0) {
        throw "psql failed against database '$Database' (exit code $exitCode). STOP."
    }
}

Write-Host "`nPreflight connection to PostgreSQL 18..." -ForegroundColor Cyan
Invoke-Psql -Database 'postgres' -Arguments @('-c', 'SELECT current_user, current_database(), version();')

Write-Host "`nBackup verified: $BackupPath ($($backupItem.Length) bytes)" -ForegroundColor Green
Write-Host 'This will permanently DROP and recreate matsui_support. The verified dump above is the recovery copy.' -ForegroundColor Yellow
$confirmation = Read-Host "Type RESET matsui_support to continue"
if ($confirmation -cne 'RESET matsui_support') {
    throw 'Confirmation did not match. Database was not changed.'
}

Write-Host "`nTerminating connections to $DatabaseName..." -ForegroundColor Cyan
Invoke-Psql -Database 'postgres' -Arguments @('-c', "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$DatabaseName' AND pid <> pg_backend_pid();")

Write-Host "`nDropping old database..." -ForegroundColor Yellow
Invoke-Psql -Database 'postgres' -Arguments @('-c', "DROP DATABASE IF EXISTS $DatabaseName;")

Write-Host "`nCreating clean database..." -ForegroundColor Cyan
Invoke-Psql -Database 'postgres' -Arguments @('-c', "CREATE DATABASE $DatabaseName OWNER $DbUser TEMPLATE template0 ENCODING 'UTF8';")

Write-Host "`nApplying complete schema..." -ForegroundColor Cyan
Invoke-Psql -Database $DatabaseName -Arguments @('-f', $SchemaPath)

Write-Host "`nLoading v3 synthetic operational data..." -ForegroundColor Cyan
Invoke-Psql -Database $DatabaseName -Arguments @('-f', $SeedPath)

Write-Host "`nValidating tables, extensions, row counts and locations..." -ForegroundColor Cyan
Invoke-Psql -Database $DatabaseName -Arguments @('-f', $VerifyPath)

# Preserve the two canonical reconstruction files in the application repository.
Copy-Item -LiteralPath $SchemaPath -Destination (Join-Path $AppDatabaseFolder 'schema.sql') -Force
Copy-Item -LiteralPath $SeedPath -Destination (Join-Path $AppDatabaseFolder 'seed-v3.sql') -Force

Write-Host "`nDATABASE REBUILD SUCCEEDED" -ForegroundColor Green
Write-Host "Database: $DatabaseName"
Write-Host 'Reconstruction files copied to src\database\schema.sql and src\database\seed-v3.sql.'
Write-Host 'document_chunks is intentionally empty. Run the existing v3 ingestion baseline next.'
Write-Host 'Legacy migrations have been left untouched until you confirm the application starts correctly.' -ForegroundColor Yellow
