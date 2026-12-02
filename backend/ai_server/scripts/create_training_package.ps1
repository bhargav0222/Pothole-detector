param(
    [string]$Destination = ""
)

$ErrorActionPreference = "Stop"
$ServiceRoot = Split-Path -Parent $PSScriptRoot
$ProjectRoot = Split-Path -Parent (Split-Path -Parent $ServiceRoot)
$SourceDataset = Join-Path $ProjectRoot "dataset\prepared\road_condition_three_class_yolov12"
$BaseWeights = Join-Path $ServiceRoot "weights\yolo12s.pt"

if (-not $Destination) {
    $Destination = Join-Path $ProjectRoot "transferable_to_drive\yolov12s_road_condition_100ep"
}

if (-not (Test-Path $SourceDataset)) {
    throw "Prepared dataset is missing: $SourceDataset"
}
if (-not (Test-Path $BaseWeights)) {
    throw "YOLOv12s base weights are missing: $BaseWeights"
}
if (Test-Path $Destination) {
    throw "Destination already exists: $Destination. Choose another -Destination rather than overwriting it."
}

New-Item -ItemType Directory -Path $Destination | Out-Null
Get-ChildItem (Join-Path $ServiceRoot "training_package") -Force |
    Where-Object { $_.Name -ne "__pycache__" } |
    Copy-Item -Destination $Destination -Recurse
Copy-Item $SourceDataset -Destination (Join-Path $Destination "road_condition_three_class_yolov12") -Recurse
Copy-Item $BaseWeights -Destination (Join-Path $Destination "yolo12s.pt")

Write-Host "Training package created at: $Destination"
