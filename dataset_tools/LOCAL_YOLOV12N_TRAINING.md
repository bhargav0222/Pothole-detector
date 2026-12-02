# Local YOLOv12n Training

This uses the canonical trained YOLOv12n model at `backend/ai/weights/road_condition_yolov12n.pt` as the starting point and the prepared three-class road-condition dataset.

Classes:

1. `pothole`
2. `crack`
3. `unpaved_or_heavy_damage`

## One-time setup

Open PowerShell in the project root and install the local training library:

```powershell
python -m pip install "ultralytics==8.4.62"
```

Check whether the laptop has an available NVIDIA GPU:

```powershell
python -c "import torch; print(torch.cuda.is_available())"
```

`False` means the script will train on CPU. It still works, but is much slower.

## Start training

```powershell
python dataset_tools\train_yolov12n_local.py --epochs 50 --batch 2
```

The first display epoch is `1/50`. That is correct: this is a new fine-tuning run beginning from the already trained model, not a base YOLO model.

Use batch size `2` for stable CPU/RAM usage. If RAM stays comfortable, stop after an epoch and restart with `--batch 4`.

## Results

The output model is saved under:

```text
runs/local_training/yolov12n_local_finetune/weights/best.pt
```

Validate it after training:

```powershell
python -c "from ultralytics import YOLO; YOLO(r'runs/local_training/yolov12n_local_finetune/weights/best.pt').val(data=r'dataset/prepared/road_condition_three_class_yolov12/data.yaml', imgsz=640, batch=2, device='cpu')"
```
