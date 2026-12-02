"""Colab-ready YOLOv12s fine-tuning script for the three-class road-condition set."""

from __future__ import annotations

import argparse
from pathlib import Path

from ultralytics import YOLO


ROOT = Path(__file__).resolve().parent


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", default=str(ROOT / "data.yaml"))
    parser.add_argument("--weights", default="yolo12s.pt")
    parser.add_argument("--epochs", type=int, default=100)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--device", default="0")
    parser.add_argument("--workers", type=int, default=2)
    parser.add_argument("--project", default="runs")
    parser.add_argument("--name", default="yolov12s_road_condition_ep100")
    parser.add_argument("--save-period", type=int, default=5)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    data_path = Path(args.data).resolve()
    if not data_path.is_file():
        raise FileNotFoundError(f"Missing dataset config: {data_path}")
    YOLO(args.weights).train(
        data=str(data_path),
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        device=args.device,
        workers=args.workers,
        project=args.project,
        name=args.name,
        pretrained=True,
        plots=True,
        save_period=args.save_period,
        patience=25,
    )


if __name__ == "__main__":
    main()
