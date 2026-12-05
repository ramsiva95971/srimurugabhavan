$ErrorActionPreference = 'Stop'

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$BackupDir = Join-Path $ProjectRoot 'backups'
$KeepDays = 30

if (-not (Test-Path $BackupDir)) {
  New-Item -ItemType Directory -Path $BackupDir | Out-Null
}

$Timestamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$BackupFile = Join-Path $BackupDir "restaurantos_db_$Timestamp.dump"

Push-Location $ProjectRoot
try {
  Write-Output "Creating PostgreSQL backup: $BackupFile"
  # Write binary dump cleanly using cmd /c redirection to avoid PowerShell encoding mangling
  cmd /c "docker compose exec -T postgres pg_dump -U restaurantos -d restaurantos_db -F c --no-owner --no-acl > `"$BackupFile`""
  if ($LASTEXITCODE -ne 0) {
    throw "pg_dump file write failed with exit code $LASTEXITCODE"
  }

  $fileInfo = Get-Item $BackupFile
  if ($fileInfo.Length -le 0) {
    throw "Backup file is empty: $BackupFile"
  }
  Write-Output "Backup created successfully ($([math]::Round($fileInfo.Length / 1KB, 2)) KB)"

  # Retain latest 30 backups
  $allBackups = Get-ChildItem -Path $BackupDir -Filter 'restaurantos_db_*.dump' | Sort-Object LastWriteTime -Descending
  if ($allBackups.Count -gt $KeepDays) {
    $toDelete = $allBackups | Select-Object -Skip $KeepDays
    foreach ($old in $toDelete) {
      Remove-Item $old.FullName -Force
      Write-Output "Pruned old backup: $($old.Name)"
    }
  }
} finally {
  Pop-Location
}
