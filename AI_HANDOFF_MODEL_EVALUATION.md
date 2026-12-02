# AI Handoff: One-Class Pothole Model Comparison

## Current Request

Evaluate the newly downloaded Hugging Face YOLOv8 pothole checkpoint against the retained YOLOv12n checkpoint on the same road-condition test split.

For this comparison, treat every annotated defect as one positive class named `road_damage`. This means original labels `pothole`, `crack`, and `unpaved_or_heavy_damage` are all positives. Do not use a three-class metric for the YOLOv8 pothole model because it has only one class.

## Required Model Files

| Model | Local path | Expected class configuration | Notes |
|---|---|---|---|
| Hugging Face YOLOv8 pothole model | `C:\Users\bharg\Downloads\Yolov8-fintuned-on-potholes.pt` | One class: pothole | Downloaded on 2026-09-07. Size is about 49.6 MB. Source: `cazzz307/Pothole-Finetuned-YoloV8`. |
| Final retained YOLOv12n model | `C:\Users\bharg\Downloads\best.pt` | Three classes: pothole, crack, unpaved/heavy damage | This must be collapsed to one class for the fair comparison. Size is about 5.26 MB. |

The Hugging Face model card is gated for file access, but the downloaded local `.pt` file above is already present. The model card describes it as a YOLOv8 pothole detector trained on a custom pothole dataset. Its claimed `>95% accuracy` is self-reported and must not be reported as an evaluated result.

## Test Dataset

Use only this held-out test split:

```text
C:\Users\bharg\Documents\pothole-reporter-main\dataset\prepared\road_condition_three_class_yolov12_detect\images\test
C:\Users\bharg\Documents\pothole-reporter-main\dataset\prepared\road_condition_three_class_yolov12_detect\labels\test
```

Dataset facts:

- 1,708 held-out images.
- 3,877 annotated objects in the test split.
- Original labels: `0=pothole`, `1=crack`, `2=unpaved_or_heavy_damage`.
- For this task, convert all label IDs to `0=road_damage` at evaluation time only. Do not overwrite any labels in the source dataset.

## Fair Evaluation Rules

1. Use `imgsz=640` for both models.
2. Use CPU unless the runtime has an explicitly available GPU. State the device in the result.
3. Load/process images sequentially or with a small batch size (`batch=4` or `8`); do not load all test images into RAM.
4. Use confidence-ranked, one-to-one matching between predictions and ground truth at IoU `>= 0.50`.
5. The YOLOv8 model's every prediction is class `road_damage`.
6. For YOLOv12n, preserve every predicted box but collapse its predicted classes to `road_damage` before matching.
7. Run the model at a low prediction confidence threshold, for example `0.001`, to construct the full precision-recall curve. Apply NMS normally.
8. Report operational precision, recall, and F1 at confidence `0.25`; select/describe the same threshold for both models.
9. Report AP50, precision, recall, F1, false positives, false negatives, true positives, number of predictions, model file size, and CPU images/second.
10. Do not call AP50 "accuracy." Object-detection AP50, precision, recall, and F1 measure different behaviour.

## Required Deliverables

Create an output folder such as:

```text
reports/model_eval/yolov8_hf_vs_yolov12n_one_class_YYYYMMDD/
```

It should contain:

- `metrics.json`: all raw metrics and test settings.
- `comparison.md`: concise results table and interpretation.
- `per_image_predictions.csv`: filename, model, prediction count, confidence details, TP/FP/FN counts.
- `pr_curve.png`: both models on the same one-class precision-recall plot.
- `confusion_summary.json`: TP/FP/FN and threshold details. A one-class detector does not need a multi-class confusion matrix.
- `sample_predictions/`: 12 to 20 clearly labelled qualitative images, including true positives, false positives, and misses for both models.

## Interpretation Rules

Use this terminology:

- **Similarity score:** IoU. It measures how much a predicted bounding box overlaps the labelled bounding box. It is not a percentage of image similarity.
- **Correct detection at IoU 0.50:** A prediction is a true positive when it overlaps an unmatched ground-truth box by at least 0.50 IoU.
- **AP50:** Area under the precision-recall curve at IoU 0.50; this is the best overall ranking metric for this requested comparison.
- **Precision:** Of boxes predicted as road damage, the fraction matching a real labelled defect.
- **Recall:** Of real labelled defects, the fraction detected by the model.
- **F1:** Harmonic balance of precision and recall.
- **False positives:** Boxes predicted on non-defect texture, shadows, lane markings, road patches, etc.
- **False negatives:** Labelled defects the model fails to detect.

Do not interpret a high score as proof that the model recognises cracks or unpaved roads semantically. The YOLOv8 model was trained for potholes only. In this one-class test, it can earn a true positive when it overlaps any road-damage label, but its per-original-class recall must also be reported to expose whether it misses cracks or unpaved damage.

## Existing Verified YOLOv12n Metrics

These are from the original three-class held-out evaluation, not the requested new one-class comparison:

| Class | AP50 | Precision | Recall |
|---|---:|---:|---:|
| Pothole | 78.31% | 74.62% | 74.64% |
| Crack | 55.30% | 57.28% | 57.28% |
| Unpaved/heavy damage | 28.83% | 41.89% | 32.29% |
| Macro | 54.15% | 57.93% | 54.74% |

Original test data: 1,708 images, 3,877 objects. Training dataset total: 15,713 images and 35,847 boxes.

Existing two-class historical comparison files are under:

```text
reports/model_eval/corrected_cross_model_20260803/
reports/model_eval/MODEL_METRICS.md
```

Do not reuse their YOLOv8 numbers as a direct result for the new Hugging Face YOLOv8 file. The older YOLOv8 weight was different and is no longer available. Run the new local checkpoint from scratch.

## Model and Paper Context

- Final model for the project currently remains YOLOv12n (`best.pt`), not YOLOv8.
- YOLOv12n was fine-tuned to distinguish potholes, cracks, and unpaved/heavily damaged surfaces.
- The Hugging Face YOLOv8 model is a separate external baseline, intended only for comparison.
- Current model-centric paper:
  `research_paper_yolov12n\YOLOv12n_Model_Centric_Road_Detection_Paper.docx`
- Current project-oriented paper:
  `research_paper_yolov12n\Pothole_Detection_YOLOv12n_Final_Revised.docx`
- Do not change paper metrics until the new one-class evaluation finishes and has been reviewed.

## Current Local Blocker

The evaluation was not run in the current Codex runtime because it does not include PyTorch or Ultralytics. Attempts to install PyTorch in a temporary local target failed before any files were installed. No dataset labels, model files, source code, or paper files were modified by this attempt.

The simplest reliable environment is Google Colab with GPU enabled, or a local Python 3.10-3.12 environment with:

```bash
pip install ultralytics torch torchvision opencv-python pandas matplotlib
```

Use the paths and rules above after mounting/copying the workspace data. Do not train either model; evaluate only.
