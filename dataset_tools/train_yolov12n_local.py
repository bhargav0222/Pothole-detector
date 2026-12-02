"""Fine-tune the current stable YOLOv12n road-condition model locally.

This intentionally starts a new fine-tuning run from trained `best.pt` weights.
Completed Ultralytics checkpoints have their optimizer state stripped, so using
`resume=True` would not provide a true epoch-by-epoch resume.
"""

from __future__ import annotations

import argparse
from pathlib import Path

import torch
from ultralytics import YOLO


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_WEIGHTS = ROOT / "backend" / "ai" / "weights" / "road_condition_yolov12n.pt"
DEFAULT_DATASET = ROOT / "dataset" / "prepared" / "road_condition_three_class_yolov12" / "data.yaml"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--weights", type=Path, default=DEFAULT_WEIGHTS)
    parser.add_argument("--data", type=Path, default=DEFAULT_DATASET)
    parser.add_argument("--epochs", type=int, default=50)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=2, help="Use 2 on CPU; try 4 only when RAM remains stable.")
    parser.add_argument("--workers", type=int, default=0, help="0 is most reliable on Windows.")
    parser.add_argument("--name", default="yolov12n_local_finetune")
    args = parser.parse_args()

    if not args.weights.exists():
        raise FileNotFoundError(f"Trained weights not found: {args.weights}")
    if not args.data.exists():
        raise FileNotFoundError(f"Dataset data.yaml not found: {args.data}")

    device = 0 if torch.cuda.is_available() else "cpu"
    print(f"Training device: {device}")
    print(f"Starting from trained weights: {args.weights}")
    print(f"Dataset: {args.data}")

    model = YOLO(str(args.weights))
    model.train(
        data=str(args.data),
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        device=device,
        workers=args.workers,
        cache=False,
        project=str(ROOT / "runs" / "local_training"),
        name=args.name,
        exist_ok=False,
    )


if __name__ == "__main__":
    main()
