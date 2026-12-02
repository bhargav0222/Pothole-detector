"""Run pothole inference and print one JSON result for the Node backend."""

import argparse
import json
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))


def default_model():
    for path in [
        os.path.join(SCRIPT_DIR, "weights", "road_condition_yolov12n.pt"),
        os.path.join(SCRIPT_DIR, "weights", "yolo12n.pt"),
    ]:
        if os.path.exists(path):
            return path
    return os.path.join(SCRIPT_DIR, "weights", "road_condition_yolov12n.pt")


def fail(message, code=1):
    print(json.dumps({"ok": False, "error": message}))
    sys.exit(code)


def run(model_path, source, conf):
    try:
        from ultralytics import YOLO
    except Exception as exc:
        fail(f"Python AI dependencies are not installed: {exc}")

    if not os.path.exists(model_path):
        fail(f"Model not found: {model_path}")
    if not os.path.exists(source):
        fail(f"Image not found: {source}")

    model = YOLO(model_path)
    results = model.predict(source=source, conf=conf, save=False, verbose=False)

    detections = []
    for result in results:
        for box in result.boxes:
            class_id = int(box.cls[0])
            confidence = float(box.conf[0])
            detections.append({
                "classId": class_id,
                "label": model.names.get(class_id, str(class_id)),
                "confidence": confidence,
            })

    max_confidence = max((item["confidence"] for item in detections), default=0)
    print(json.dumps({
        "ok": True,
        "isPothole": any(item["label"] == "pothole" for item in detections),
        "confidence": max_confidence,
        "detections": detections,
    }))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", default=default_model())
    parser.add_argument("--source", required=True)
    parser.add_argument("--conf", type=float, default=0.4)
    args = parser.parse_args()
    run(args.model, args.source, args.conf)
