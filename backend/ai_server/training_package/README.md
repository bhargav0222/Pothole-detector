# YOLOv12s Google Colab Training Package

This folder is copied with the prepared three-class dataset into the Google Drive upload package. It trains only these labels:

- `pothole`
- `crack`
- `unpaved_or_heavy_damage`

## Colab steps

1. In Colab, select **Runtime -> Change runtime type -> T4 GPU**.
2. Upload the complete `transferable_to_drive/yolov12s_road_condition_100ep` folder to `My Drive/project capstone` using Google Drive for desktop or **New -> Folder upload**. Keeping it as a folder avoids another large local compression step.
3. Run:

```python
from google.colab import drive
drive.mount('/content/drive')
!cp -r "/content/drive/MyDrive/project capstone/yolov12s_road_condition_100ep" /content/
%cd /content/yolov12s_road_condition_100ep
!pip install -q -r requirements.txt
```

4. Train the model:

```python
!python train_yolov12s_100epochs.py \
  --data /content/yolov12s_road_condition_100ep/data.yaml \
  --weights /content/yolov12s_road_condition_100ep/yolo12s.pt \
  --epochs 100 --imgsz 640 --batch 16 --device 0 --workers 2 \
  --project "/content/drive/MyDrive/project capstone/runs" \
  --name yolov12s_road_condition_ep100 --save-period 5
```

5. Download the resulting file:

```text
/content/drive/MyDrive/project capstone/runs/yolov12s_road_condition_ep100/weights/best.pt
```

Copy that file to `backend/ai_server/weights/best.pt`, then call `POST /api/v1/model/reload`.

`best.pt` is the model to deploy. `last.pt` is only for resuming interrupted training.
