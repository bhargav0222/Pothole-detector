from __future__ import annotations

import argparse
from pathlib import Path

from ultralytics import YOLO


ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DATASET = ROOT / "dataset" / "prepared" / "road_condition_yolov12_detect" / "data.yaml"
DEFAULT_PROJECT = ROOT / "backend" / "ai" / "runs" / "road_condition"
DEFAULT_WEIGHTS = ROOT / "backend" / "ai" / "weights" / "yolo12n.pt"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Fine-tune YOLOv12n for road-condition damage detection."
    )
    parser.add_argument("--data", default=str(DEFAULT_DATASET), help="YOLO data.yaml path.")
    parser.add_argument("--weights", default=str(DEFAULT_WEIGHTS), help="Starting model weights.")
    parser.add_argument("--epochs", type=int, default=100)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--device", default=None, help="Example: 0 for GPU, cpu for CPU.")
    parser.add_argument("--name", default="yolov12n_road_condition")
    parser.add_argument("--fraction", type=float, default=1.0, help="Dataset fraction for smoke tests.")
    parser.add_argument("--workers", type=int, default=2)
    parser.add_argument("--save-period", type=int, default=-1, help="Save checkpoint every N epochs.")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    data_path = Path(args.data).resolve()
    if not data_path.exists():
        raise FileNotFoundError(f"Dataset config not found: {data_path}")

    model = YOLO(args.weights)
    model.train(
        data=str(data_path),
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        device=args.device,
        project=str(DEFAULT_PROJECT),
        name=args.name,
        pretrained=True,
        plots=True,
        fraction=args.fraction,
        workers=args.workers,
        save_period=args.save_period,
    )


if __name__ == "__main__":
    main()
