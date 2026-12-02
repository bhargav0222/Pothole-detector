"""Evaluate YOLO road-condition checkpoints on the corrected three-class test split."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from ultralytics import YOLO


ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DATA = ROOT / "dataset" / "prepared" / "road_condition_three_class_yolov12_detect" / "data.yaml"
DEFAULT_RETAINED = ROOT / "backend" / "ai" / "weights" / "road_condition_yolov12n.pt"
DEFAULT_EPOCH35 = Path(r"C:\Users\bharg\Downloads\epoch35.pt")


def evaluate(name: str, weights: Path, data: Path, batch: int, imgsz: int) -> dict:
    if not weights.is_file():
        raise FileNotFoundError(weights)

    metrics = YOLO(str(weights)).val(
        data=str(data),
        split="test",
        imgsz=imgsz,
        batch=batch,
        device="cpu",
        workers=2,
        plots=False,
        verbose=False,
    )
    names = metrics.names
    per_class = {}
    for index, class_name in names.items():
        per_class[str(class_name)] = {
            "precision": float(metrics.box.p[index]),
            "recall": float(metrics.box.r[index]),
            "map50": float(metrics.box.ap50[index]),
            "map50_95": float(metrics.box.ap[index]),
        }

    return {
        "name": name,
        "weights": str(weights),
        "checkpoint_size_mb": weights.stat().st_size / 1024 / 1024,
        "overall": {
            "precision": float(metrics.box.mp),
            "recall": float(metrics.box.mr),
            "map50": float(metrics.box.map50),
            "map50_95": float(metrics.box.map),
        },
        "per_class": per_class,
        "speed_ms_per_image": {key: float(value) for key, value in metrics.speed.items()},
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", type=Path, default=DEFAULT_DATA)
    parser.add_argument("--epoch35", type=Path, default=DEFAULT_EPOCH35)
    parser.add_argument("--retained", type=Path, default=DEFAULT_RETAINED)
    parser.add_argument("--batch", type=int, default=8)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()

    result = {
        "dataset": str(args.data),
        "split": "test",
        "classes": ["pothole", "crack", "unpaved_or_heavy_damage"],
        "batch": args.batch,
        "imgsz": args.imgsz,
        "models": [
            evaluate("epoch35", args.epoch35, args.data, args.batch, args.imgsz),
            evaluate("retained_yolov12n", args.retained, args.data, args.batch, args.imgsz),
        ],
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
