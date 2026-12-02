from __future__ import annotations

import argparse
import shutil
from pathlib import Path

from ultralytics import YOLO


ROOT = Path(__file__).resolve().parents[2]
DEFAULT_WEIGHTS = (
    ROOT
    / "backend"
    / "ai"
    / "runs"
    / "road_condition"
    / "yolov12n_road_condition"
    / "weights"
    / "best.pt"
)
DEFAULT_OUTPUT = ROOT / "backend" / "ai" / "weights" / "road_condition_yolov12n.onnx"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Export trained road-condition YOLOv12n to ONNX.")
    parser.add_argument("--weights", default=str(DEFAULT_WEIGHTS), help="Trained .pt file.")
    parser.add_argument("--output", default=str(DEFAULT_OUTPUT), help="Final ONNX output path.")
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--opset", type=int, default=12)
    parser.add_argument("--simplify", action="store_true")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    weights_path = Path(args.weights).resolve()
    output_path = Path(args.output).resolve()
    if not weights_path.exists():
        raise FileNotFoundError(f"Trained weights not found: {weights_path}")

    model = YOLO(str(weights_path))
    exported_path = Path(
        model.export(format="onnx", imgsz=args.imgsz, opset=args.opset, simplify=args.simplify)
    ).resolve()

    output_path.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(exported_path, output_path)
    print(f"ONNX model ready: {output_path}")


if __name__ == "__main__":
    main()
