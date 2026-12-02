param(
    [string]$SourceRoot = "dataset/source_new_yolov12",
    [string]$OutputRoot = "dataset/prepared/road_condition_three_class_yolov12"
)

$ErrorActionPreference = "Stop"

$finalNames = @("pothole", "crack", "unpaved_or_heavy_damage")

function Convert-ToDetectionLine([string[]]$Parts, [int]$TargetClass) {
    if ($Parts.Count -eq 5) {
        return ((@([string]$TargetClass) + $Parts[1..4]) -join " ")
    }

    if ($Parts.Count -lt 7 -or (($Parts.Count - 1) % 2 -ne 0)) {
        return $null
    }

    $xs = New-Object System.Collections.Generic.List[double]
    $ys = New-Object System.Collections.Generic.List[double]
    for ($index = 1; $index -lt $Parts.Count; $index += 2) {
        $xs.Add([Math]::Max(0.0, [Math]::Min(1.0, [double]$Parts[$index])))
        $ys.Add([Math]::Max(0.0, [Math]::Min(1.0, [double]$Parts[$index + 1])))
    }

    $minX = ($xs | Measure-Object -Minimum).Minimum
    $maxX = ($xs | Measure-Object -Maximum).Maximum
    $minY = ($ys | Measure-Object -Minimum).Minimum
    $maxY = ($ys | Measure-Object -Maximum).Maximum
    $width = [Math]::Max(0.0, $maxX - $minX)
    $height = [Math]::Max(0.0, $maxY - $minY)
    if ($width -le 0 -or $height -le 0) {
        return $null
    }

    return ("{0} {1:F6} {2:F6} {3:F6} {4:F6}" -f $TargetClass, ($minX + $width / 2), ($minY + $height / 2), $width, $height)
}

$datasets = @(
    @{
        Name = "New pothole detection.v2i.yolov12"
        Prefix = "new_pothole"
        Map = @{ "0" = 0 }
    },
    @{
        Name = "Road Crack Detection.v1i.yolov12"
        Prefix = "road_crack"
        Map = @{
            "0" = 1 # Alligator
            "1" = 1 # Edge Cracking
            "2" = 1 # Longitudinal
            "3" = 0 # PotHole
            "4" = 2 # Ravelling
            "5" = 2 # Rutting
            "6" = 2 # Striping
        }
    },
    @{
        Name = "Road Damage Dataset.v2i.yolov12"
        Prefix = "road_damage"
        Map = @{
            "0" = 1 # Alligator
            "1" = 1 # Edge Cracking
            "2" = 1 # Lateral-Crack
            "3" = 1 # Longitudinal-Crack
            "4" = 2 # Ravelling
            "5" = 2 # Rutting
            "6" = 2 # Striping
            "7" = 0 # pothole
        }
    }
)

$splitMap = @{
    "train" = "train"
    "valid" = "val"
    "test" = "test"
}

if (Test-Path -LiteralPath $OutputRoot) {
    $archiveRoot = Join-Path (Split-Path -Parent $OutputRoot) ("_archived_" + (Split-Path -Leaf $OutputRoot) + "_" + (Get-Date -Format "yyyyMMdd_HHmmss"))
    Move-Item -LiteralPath $OutputRoot -Destination $archiveRoot
}

foreach ($split in @("train", "val", "test")) {
    New-Item -ItemType Directory -Force -Path (Join-Path $OutputRoot "images/$split") | Out-Null
    New-Item -ItemType Directory -Force -Path (Join-Path $OutputRoot "labels/$split") | Out-Null
}

$summary = @()
$classCounts = @{
    "pothole" = 0
    "crack" = 0
    "unpaved_or_heavy_damage" = 0
}

foreach ($dataset in $datasets) {
    $datasetRoot = Join-Path $SourceRoot $dataset.Name
    foreach ($sourceSplit in $splitMap.Keys) {
        $targetSplit = $splitMap[$sourceSplit]
        $imageDir = Join-Path $datasetRoot "$sourceSplit/images"
        $labelDir = Join-Path $datasetRoot "$sourceSplit/labels"
        if (-not (Test-Path -LiteralPath $imageDir)) {
            continue
        }

        $copiedImages = 0
        $copiedLabels = 0
        $skippedNoMappedLabel = 0

        foreach ($image in Get-ChildItem -LiteralPath $imageDir -File) {
            if ($image.Extension -notmatch "^\.(jpg|jpeg|png)$") {
                continue
            }

            $labelPath = Join-Path $labelDir ([System.IO.Path]::ChangeExtension($image.Name, ".txt"))
            if (-not (Test-Path -LiteralPath $labelPath)) {
                $skippedNoMappedLabel++
                continue
            }

            $mappedLines = @()
            foreach ($line in Get-Content -LiteralPath $labelPath) {
                $trimmed = $line.Trim()
                if (-not $trimmed) {
                    continue
                }
                $parts = $trimmed -split "\s+"
                $sourceClass = $parts[0]
                if (-not $dataset.Map.ContainsKey($sourceClass)) {
                    continue
                }
                $targetClass = [int]$dataset.Map[$sourceClass]
                $mappedLine = Convert-ToDetectionLine $parts $targetClass
                if ($null -eq $mappedLine) {
                    continue
                }
                $mappedLines += $mappedLine
                $classCounts[$finalNames[$targetClass]]++
            }

            if ($mappedLines.Count -eq 0) {
                $skippedNoMappedLabel++
                continue
            }

            $safeStem = "{0}_{1}" -f $dataset.Prefix, $image.BaseName
            $targetImage = Join-Path $OutputRoot ("images/$targetSplit/{0}{1}" -f $safeStem, $image.Extension.ToLowerInvariant())
            $targetLabel = Join-Path $OutputRoot ("labels/$targetSplit/{0}.txt" -f $safeStem)
            Copy-Item -LiteralPath $image.FullName -Destination $targetImage -Force
            Set-Content -LiteralPath $targetLabel -Value $mappedLines -Encoding ASCII
            $copiedImages++
            $copiedLabels++
        }

        $summary += [PSCustomObject]@{
            Dataset = $dataset.Name
            SourceSplit = $sourceSplit
            TargetSplit = $targetSplit
            ImagesCopied = $copiedImages
            LabelsCopied = $copiedLabels
            SkippedNoMappedLabel = $skippedNoMappedLabel
        }
    }
}

$absoluteOutputRoot = (Resolve-Path -LiteralPath $OutputRoot).Path.Replace("\", "/")
$yaml = @"
path: $absoluteOutputRoot
train: images/train
val: images/val
test: images/test

nc: 3
names:
  0: pothole
  1: crack
  2: unpaved_or_heavy_damage
"@
Set-Content -LiteralPath (Join-Path $OutputRoot "data.yaml") -Value $yaml -Encoding ASCII

$report = @()
$report += "# Three-Class Road Condition Dataset"
$report += ""
$report += "Final classes:"
$report += "- 0: pothole"
$report += "- 1: crack"
$report += "- 2: unpaved_or_heavy_damage"
$report += ""
$report += "Source datasets are stored in `dataset/source_new_yolov12`."
$report += "Older prepared datasets were not modified."
$report += ""
$report += "## Build Summary"
$report += ""
$report += "| Dataset | Source Split | Target Split | Images Copied | Labels Copied | Skipped |"
$report += "| --- | --- | --- | ---: | ---: | ---: |"
foreach ($row in $summary) {
    $report += "| $($row.Dataset) | $($row.SourceSplit) | $($row.TargetSplit) | $($row.ImagesCopied) | $($row.LabelsCopied) | $($row.SkippedNoMappedLabel) |"
}
$report += ""
$report += "## Object Counts"
$report += ""
foreach ($name in $finalNames) {
    $report += "- ${name}: $($classCounts[$name]) boxes"
}
Set-Content -LiteralPath (Join-Path $OutputRoot "dataset_report.md") -Value $report -Encoding ASCII

$summary | Format-Table -AutoSize
""
"Class box counts:"
foreach ($name in $finalNames) {
    "${name}: $($classCounts[$name])"
}
""
"Created: $OutputRoot"
