param(
  [string]$Destination = ""
)

$ErrorActionPreference = "Stop"
$BackendRoot = Split-Path -Parent $PSScriptRoot
if (-not $Destination) {
  $Destination = Join-Path $PSScriptRoot "release"
}
if (Test-Path $Destination) {
  throw "Destination already exists: $Destination"
}

New-Item -ItemType Directory -Path $Destination | Out-Null
Copy-Item (Join-Path $BackendRoot "src") -Destination $Destination -Recurse
Copy-Item (Join-Path $BackendRoot "prisma") -Destination $Destination -Recurse
Copy-Item (Join-Path $BackendRoot "package.json") -Destination $Destination
Copy-Item (Join-Path $BackendRoot "package-lock.json") -Destination $Destination
Copy-Item (Join-Path $BackendRoot "tsconfig.json") -Destination $Destination
Copy-Item (Join-Path $PSScriptRoot "ecosystem.config.cjs") -Destination $Destination
Copy-Item (Join-Path $PSScriptRoot ".env.example") -Destination $Destination
Write-Host "AWS API release source created at: $Destination"
