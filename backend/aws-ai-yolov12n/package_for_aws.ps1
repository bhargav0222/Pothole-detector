param(
  [string]$Destination = ""
)

$ErrorActionPreference = "Stop"
$Source = $PSScriptRoot
if (-not $Destination) {
  $ProjectRoot = Split-Path -Parent (Split-Path -Parent $Source)
  $Destination = Join-Path $ProjectRoot "aws-ai-yolov12n-upload"
}
if (Test-Path $Destination) {
  throw "Destination already exists: $Destination"
}

New-Item -ItemType Directory -Path $Destination | Out-Null
Copy-Item (Join-Path $Source "app") -Destination $Destination -Recurse
Copy-Item (Join-Path $Source "weights") -Destination $Destination -Recurse
Copy-Item (Join-Path $Source "requirements.txt") -Destination $Destination
Copy-Item (Join-Path $Source ".env.example") -Destination $Destination
Copy-Item (Join-Path $Source "model-version.json") -Destination $Destination
Copy-Item (Join-Path $Source "replace-active-model.sh") -Destination $Destination
Copy-Item (Join-Path $Source "pothole-ai.service") -Destination $Destination
Copy-Item (Join-Path $Source "README.md") -Destination $Destination
Write-Host "AWS YOLOv12n package created at: $Destination"
