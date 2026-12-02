# Colab Training Commands

Upload these files/folders to Google Drive under:

`MyDrive/pothole_training/`

Required files:

- `road_condition_three_class_yolov12.zip`
- `yolo12n.pt`
- `train_yolov12n_road_condition.py`
- `requirements-yolov12.txt`

Run in Google Colab:

```python
from google.colab import drive
drive.mount('/content/drive')
```

```python
!mkdir -p /content/pothole_training
!unzip -q "/content/drive/MyDrive/pothole_training/road_condition_three_class_yolov12.zip" -d /content/pothole_training
```

```python
!pip install ultralytics
```

Train first 5 epochs:

```python
from ultralytics import YOLO

model = YOLO("/content/drive/MyDrive/pothole_training/yolo12n.pt")

model.train(
    data="/content/pothole_training/road_condition_three_class_yolov12/data.yaml",
    epochs=5,
    imgsz=640,
    batch=8,
    device=0,
    workers=2,
    project="/content/drive/MyDrive/pothole_training/runs",
    name="yolov12n_three_class_ep005"
)
```

Continue the next 5 epochs:

```python
from ultralytics import YOLO

model = YOLO("/content/drive/MyDrive/pothole_training/runs/yolov12n_three_class_ep005/weights/best.pt")

model.train(
    data="/content/pothole_training/road_condition_three_class_yolov12/data.yaml",
    epochs=10,
    imgsz=640,
    batch=8,
    device=0,
    workers=2,
    project="/content/drive/MyDrive/pothole_training/runs",
    name="yolov12n_three_class_ep010"
)
```

Repeat by loading the previous `best.pt` and increasing `epochs` to `15`, `20`, `25`, up to `50`.
