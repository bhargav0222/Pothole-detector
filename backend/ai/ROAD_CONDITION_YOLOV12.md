# Road Condition YOLOv12n Training

This is the active road-condition model path. The validated three-class YOLOv12n model is used by both the mobile app and backend validation.

## Dataset

Prepared detection dataset:

```text
dataset/prepared/road_condition_yolov12_detect/data.yaml
```

It contains:

- damage images with YOLO detection labels
- good-road/smooth-road images with empty labels, so the model learns to return no object when the road is acceptable
- train/val/test splits

Active detection classes:

```text
0: pothole
1: crack
2: unpaved_or_heavy_damage
```

## Setup

```bash
cd backend/ai
pip install -r requirements-yolov12.txt
```

## Train YOLOv12n

```bash
python train_yolov12n_road_condition.py --epochs 100 --imgsz 640 --batch 16 --device 0
```

Use `--device cpu` only for a quick smoke test. Full training should run on GPU.

Expected best weights:

```text
backend/ai/runs/road_condition/yolov12n_road_condition/weights/best.pt
```

## Export For Mobile

```bash
python export_road_condition_onnx.py --weights backend/ai/runs/road_condition/yolov12n_road_condition/weights/best.pt --simplify
```

Expected ONNX output:

```text
backend/ai/weights/road_condition_yolov12n.onnx
```

After training a replacement model, export it, run the validation comparison, then replace `backend/ai/weights/road_condition_yolov12n.onnx` and `mobile/assets/models/road_condition_yolov12n.onnx` together.
