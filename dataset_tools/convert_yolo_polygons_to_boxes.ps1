param(
  [string]$SourceDataset = "dataset\prepared\road_condition_yolov12",
  [string]$OutputDataset = "dataset\prepared\road_condition_yolov12_detect",
  [string[]]$ClassNames = @()
)

$ErrorActionPreference = "Stop"

function Ensure-Dir([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) {
    New-Item -ItemType Directory -Path $Path | Out-Null
  }
}

function New-DataLink([string]$Source, [string]$Destination) {
  Ensure-Dir (Split-Path -Parent $Destination)
  if (Test-Path -LiteralPath $Destination) {
    return
  }

  try {
    New-Item -ItemType HardLink -Path $Destination -Target $Source | Out-Null
  } catch {
    Copy-Item -LiteralPath $Source -Destination $Destination
  }
}

function Clamp01([double]$Value) {
  return [Math]::Max(0.0, [Math]::Min(1.0, $Value))
}

$source = Resolve-Path -LiteralPath $SourceDataset
Ensure-Dir $OutputDataset

foreach ($split in @("train", "val", "test")) {
  $sourceImages = Join-Path $source "images\$split"
  $sourceLabels = Join-Path $source "labels\$split"
  $targetImages = Join-Path $OutputDataset "images\$split"
  $targetLabels = Join-Path $OutputDataset "labels\$split"
  Ensure-Dir $targetImages
  Ensure-Dir $targetLabels

  Get-ChildItem -LiteralPath $sourceImages -File -Include *.jpg,*.jpeg,*.png -Recurse | ForEach-Object {
    New-DataLink $_.FullName (Join-Path $targetImages $_.Name)
  }

  Get-ChildItem -LiteralPath $sourceLabels -File -Filter *.txt -Recurse | ForEach-Object {
    $converted = New-Object System.Collections.Generic.List[string]
    foreach ($line in Get-Content -LiteralPath $_.FullName) {
      $trimmed = $line.Trim()
      if (-not $trimmed) {
        continue
      }

      $parts = $trimmed -split "\s+"
      if ($parts.Count -eq 5) {
        $converted.Add($trimmed)
        continue
      }

      if ($parts.Count -lt 7 -or (($parts.Count - 1) % 2 -ne 0)) {
        continue
      }

      $classId = $parts[0]
      $xs = New-Object System.Collections.Generic.List[double]
      $ys = New-Object System.Collections.Generic.List[double]
      for ($i = 1; $i -lt $parts.Count; $i += 2) {
        $xs.Add([double]$parts[$i])
        $ys.Add([double]$parts[$i + 1])
      }

      $minX = Clamp01 (($xs | Measure-Object -Minimum).Minimum)
      $maxX = Clamp01 (($xs | Measure-Object -Maximum).Maximum)
      $minY = Clamp01 (($ys | Measure-Object -Minimum).Minimum)
      $maxY = Clamp01 (($ys | Measure-Object -Maximum).Maximum)
      $width = [Math]::Max(0.0, $maxX - $minX)
      $height = [Math]::Max(0.0, $maxY - $minY)
      if ($width -le 0 -or $height -le 0) {
        continue
      }

      $centerX = $minX + ($width / 2)
      $centerY = $minY + ($height / 2)
      $converted.Add(("{0} {1:F6} {2:F6} {3:F6} {4:F6}" -f $classId, $centerX, $centerY, $width, $height))
    }

    Set-Content -LiteralPath (Join-Path $targetLabels $_.Name) -Value $converted
  }
}

$outputYaml = (Resolve-Path -LiteralPath $OutputDataset).Path.Replace("\", "/")
$yaml = @(
  "path: $outputYaml",
  "train: images/train",
  "val: images/val",
  "test: images/test",
  "names:"
)
if ($ClassNames.Count -eq 1 -and $ClassNames[0].Contains(",")) {
  $ClassNames = $ClassNames[0] -split ","
}
if ($ClassNames.Count -gt 0) {
  for ($index = 0; $index -lt $ClassNames.Count; $index++) {
    $yaml += "  ${index}: $($ClassNames[$index])"
  }
} else {
  $yaml += @(
    "  0: damage_class_0",
    "  1: damage_class_1",
    "  2: damage_class_2"
  )
}
Set-Content -LiteralPath (Join-Path $OutputDataset "data.yaml") -Value $yaml

$report = @()
$report += "# YOLO Detection Dataset"
$report += ""
$report += "Source polygon/segment dataset: $source"
$report += "Output detection-box dataset: $((Resolve-Path -LiteralPath $OutputDataset).Path)"
$report += ""
$report += "Polygon labels were converted into YOLO detection boxes using min/max x/y coordinates, clamped to 0..1."
$report += "Empty labels are preserved for good-road/background images."
$report += ""
$report += "| Split | Images | Labels |"
$report += "| --- | ---: | ---: |"
foreach ($split in @("train", "val", "test")) {
  $imageCount = (Get-ChildItem -LiteralPath (Join-Path $OutputDataset "images\$split") -File -Include *.jpg,*.jpeg,*.png -Recurse).Count
  $labelCount = (Get-ChildItem -LiteralPath (Join-Path $OutputDataset "labels\$split") -File -Filter *.txt -Recurse).Count
  $report += "| $split | $imageCount | $labelCount |"
}
Set-Content -LiteralPath (Join-Path $OutputDataset "dataset_report.md") -Value $report

$rows = foreach ($split in @("train", "val", "test")) {
  $imageCount = (Get-ChildItem -LiteralPath (Join-Path $OutputDataset "images\$split") -File -Include *.jpg,*.jpeg,*.png -Recurse).Count
  $labelCount = (Get-ChildItem -LiteralPath (Join-Path $OutputDataset "labels\$split") -File -Filter *.txt -Recurse).Count
  [PSCustomObject]@{Split=$split; Images=$imageCount; Labels=$labelCount}
}
$rows | Format-Table -AutoSize

Write-Host "Detection dataset: $OutputDataset"
