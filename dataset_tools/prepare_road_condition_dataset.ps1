param(
  [string]$SourceRoot = "dataset\Road Surface Recognition Dataset",
  [string]$OutputRoot = "dataset\prepared",
  [int]$TrainPercent = 80,
  [int]$ValPercent = 10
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

function Get-StableSplit([string]$Key, [int]$TrainPercent, [int]$ValPercent) {
  $hash = [System.Security.Cryptography.SHA1]::Create()
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($Key)
  $digest = $hash.ComputeHash($bytes)
  $bucket = [BitConverter]::ToUInt32($digest, 0) % 100

  if ($bucket -lt $TrainPercent) {
    return "train"
  }

  if ($bucket -lt ($TrainPercent + $ValPercent)) {
    return "val"
  }

  return "test"
}

function Sanitize-Name([string]$Name) {
  return ($Name.ToLowerInvariant() -replace "[^a-z0-9]+", "_" -replace "^_+|_+$", "")
}

$sourceRootPath = Resolve-Path -LiteralPath $SourceRoot
$preparedRoot = Join-Path $OutputRoot "road_condition_yolov12"
$byClassRoot = Join-Path $OutputRoot "road_condition_by_class"
$manifestRoot = Join-Path $preparedRoot "manifests"
$damageImageRoot = Join-Path $sourceRootPath "Road_Damage_Dataset\data\images"
$damageLabelRoot = Join-Path $sourceRootPath "Road_Damage_Dataset\data\labels"
$surfaceRoot = Join-Path $sourceRootPath "Road_Surface"

$detectionClassNames = @("damage_class_0", "damage_class_1", "damage_class_2")
$records = New-Object System.Collections.Generic.List[object]
$classCounts = @{}

foreach ($split in @("train", "val", "test")) {
  Ensure-Dir (Join-Path $preparedRoot "images\$split")
  Ensure-Dir (Join-Path $preparedRoot "labels\$split")
}

Ensure-Dir $manifestRoot

$damageImages = Get-ChildItem -LiteralPath $damageImageRoot -File -Include *.jpg,*.jpeg,*.png -Recurse
foreach ($image in $damageImages) {
  $baseName = [System.IO.Path]::GetFileNameWithoutExtension($image.Name)
  $label = Join-Path $damageLabelRoot "$baseName.txt"
  if (-not (Test-Path -LiteralPath $label)) {
    continue
  }

  $split = Get-StableSplit $image.Name $TrainPercent $ValPercent
  $targetImageName = "damage_$($image.Name)"
  $targetLabelName = "damage_$baseName.txt"
  $targetImage = Join-Path $preparedRoot "images\$split\$targetImageName"
  $targetLabel = Join-Path $preparedRoot "labels\$split\$targetLabelName"

  New-DataLink $image.FullName $targetImage
  New-DataLink (Resolve-Path -LiteralPath $label).Path $targetLabel

  $ids = New-Object System.Collections.Generic.HashSet[string]
  foreach ($line in Get-Content -LiteralPath $label) {
    $trimmed = $line.Trim()
    if (-not $trimmed) {
      continue
    }

    $classId = ($trimmed -split "\s+")[0]
    [void]$ids.Add($classId)
    if (-not $classCounts.ContainsKey($classId)) {
      $classCounts[$classId] = 0
    }
    $classCounts[$classId] += 1
  }

  foreach ($classId in $ids) {
    $className = if ([int]$classId -lt $detectionClassNames.Count) { $detectionClassNames[[int]$classId] } else { "damage_class_$classId" }
    New-DataLink $image.FullName (Join-Path $byClassRoot "detection\$className\$targetImageName")
  }

  $records.Add([PSCustomObject]@{
    split = $split
    source_type = "damage_detection"
    class_names = (($ids | ForEach-Object { if ([int]$_ -lt $detectionClassNames.Count) { $detectionClassNames[[int]$_] } else { "damage_class_$_" } }) -join "|")
    image = $targetImage
    label = $targetLabel
    original = $image.FullName
  })
}

$surfaceImages = Get-ChildItem -LiteralPath $surfaceRoot -File -Include *.jpg,*.jpeg,*.png -Recurse
foreach ($image in $surfaceImages) {
  $relative = $image.FullName.Substring($surfaceRoot.Length + 1)
  $parts = $relative -split "[\\/]"
  if ($parts.Count -lt 4) {
    continue
  }

  $surfaceClass = Sanitize-Name $parts[2]
  $split = Get-StableSplit $relative $TrainPercent $ValPercent
  $targetImageName = "surface_${surfaceClass}_$($image.Name)"
  $targetLabelName = [System.IO.Path]::ChangeExtension($targetImageName, ".txt")
  $targetImage = Join-Path $preparedRoot "images\$split\$targetImageName"
  $targetLabel = Join-Path $preparedRoot "labels\$split\$targetLabelName"

  New-DataLink $image.FullName $targetImage
  Ensure-Dir (Split-Path -Parent $targetLabel)
  if (-not (Test-Path -LiteralPath $targetLabel)) {
    Set-Content -LiteralPath $targetLabel -Value "" -NoNewline
  }

  New-DataLink $image.FullName (Join-Path $byClassRoot "surface\$surfaceClass\$targetImageName")

  $records.Add([PSCustomObject]@{
    split = $split
    source_type = "surface_negative"
    class_names = $surfaceClass
    image = $targetImage
    label = $targetLabel
    original = $image.FullName
  })
}

$preparedRootYaml = (Resolve-Path -LiteralPath $preparedRoot).Path.Replace("\", "/")
$yamlLines = @(
  "path: $preparedRootYaml",
  "train: images/train",
  "val: images/val",
  "test: images/test",
  "names:",
  "  0: damage_class_0",
  "  1: damage_class_1",
  "  2: damage_class_2"
)
Set-Content -LiteralPath (Join-Path $preparedRoot "data.yaml") -Value $yamlLines

$records | Export-Csv -LiteralPath (Join-Path $manifestRoot "all.csv") -NoTypeInformation
foreach ($split in @("train", "val", "test")) {
  $records | Where-Object { $_.split -eq $split } | Export-Csv -LiteralPath (Join-Path $manifestRoot "$split.csv") -NoTypeInformation
}

$summary = @()
$summary += "# Road Condition Dataset Preparation"
$summary += ""
$summary += "Source: $sourceRootPath"
$summary += "Prepared YOLO dataset: $((Resolve-Path -LiteralPath $preparedRoot).Path)"
$summary += "Class-organized review folder: $((Resolve-Path -LiteralPath $byClassRoot).Path)"
$summary += ""
$summary += "## YOLO Detection Classes"
$summary += ""
$summary += "| Class ID | Temporary Name | Box/Polygon Count |"
$summary += "| --- | --- | ---: |"
foreach ($classId in ($classCounts.Keys | Sort-Object {[int]$_})) {
  $className = if ([int]$classId -lt $detectionClassNames.Count) { $detectionClassNames[[int]$classId] } else { "damage_class_$classId" }
  $summary += "| $classId | $className | $($classCounts[$classId]) |"
}
$summary += ""
$summary += "## Records By Split"
$summary += ""
$summary += "| Split | Damage Images | Negative Surface Images | Total |"
$summary += "| --- | ---: | ---: | ---: |"
foreach ($split in @("train", "val", "test")) {
  $damageCount = ($records | Where-Object { $_.split -eq $split -and $_.source_type -eq "damage_detection" }).Count
  $negativeCount = ($records | Where-Object { $_.split -eq $split -and $_.source_type -eq "surface_negative" }).Count
  $summary += "| $split | $damageCount | $negativeCount | $($damageCount + $negativeCount) |"
}
$summary += ""
$summary += "## Surface Negative Classes"
$summary += ""
$records |
  Where-Object { $_.source_type -eq "surface_negative" } |
  Group-Object class_names |
  Sort-Object Name |
  ForEach-Object { $summary += "- $($_.Name): $($_.Count) images" }
$summary += ""
$summary += "Note: surface images are added as negative/background examples with empty YOLO label files. This teaches the detector to return no road-damage object when the road condition is acceptable."
$summary += "The detection class names are temporary because the source dataset does not include a class-name YAML. Rename them once the exact class meaning for IDs 0, 1, and 2 is confirmed."

Set-Content -LiteralPath (Join-Path $preparedRoot "dataset_report.md") -Value $summary

$records |
  Group-Object split |
  Sort-Object Name |
  ForEach-Object { [PSCustomObject]@{Split=$_.Name; Records=$_.Count} } |
  Format-Table -AutoSize

Write-Host "Prepared dataset: $preparedRoot"
Write-Host "Class review folder: $byClassRoot"
