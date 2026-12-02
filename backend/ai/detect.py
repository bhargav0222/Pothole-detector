"""Run single-image inference with the fine-tuned YOLOv12n road-condition model."""

import argparse
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))


def default_model():
    for p in [
        os.path.join(SCRIPT_DIR, "weights", "road_condition_yolov12n.pt"),
        os.path.join(SCRIPT_DIR, "weights", "yolo12n.pt"),
    ]:
        if os.path.exists(p):
            return p
    return os.path.join(SCRIPT_DIR, "weights", "road_condition_yolov12n.pt")


def run(model_path, source, conf):
    from ultralytics import YOLO

    if not os.path.exists(model_path):
        print(f"Error: model '{model_path}' not found."); sys.exit(1)
    if not os.path.exists(source):
        print(f"Error: source '{source}' not found."); sys.exit(1)

    model = YOLO(model_path)
    results = model.predict(source=source, conf=conf, save=True,
                            project=os.path.join(SCRIPT_DIR, "runs", "detect"), name="predict")

    for r in results:
        if len(r.boxes) == 0:
            print("No objects detected.")
        else:
            print(f"Detected {len(r.boxes)} object(s):")
            for box in r.boxes:
                cls = model.names[int(box.cls[0])]
                print(f"  {cls}: {float(box.conf[0]):.2f}")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--model",  default=default_model())
    p.add_argument("--source", required=True, help="Image or directory path")
    p.add_argument("--conf",   type=float, default=0.4)
    a = p.parse_args()
    run(a.model, a.source, a.conf)
