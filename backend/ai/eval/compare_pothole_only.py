from __future__ import annotations

import argparse
import csv
import gc
import json
import time
from dataclasses import dataclass
from pathlib import Path

from PIL import Image
from ultralytics import YOLO


@dataclass
class Detection:
    image_id: str
    conf: float
    box: tuple[float, float, float, float]


def read_labels(label_path: Path, image_path: Path) -> list[Detection]:
    if not label_path.exists():
        return []

    with Image.open(image_path) as img:
        width, height = img.size

    labels: list[Detection] = []
    for line in label_path.read_text().splitlines():
        parts = line.strip().split()
        if len(parts) < 5:
            continue
        x, y, w, h = map(float, parts[1:5])
        labels.append(
            Detection(
                image_path.stem,
                1.0,
                (
                    (x - w / 2) * width,
                    (y - h / 2) * height,
                    (x + w / 2) * width,
                    (y + h / 2) * height,
                ),
            )
        )
    return labels


def iou(a: tuple[float, float, float, float], b: tuple[float, float, float, float]) -> float:
    ax1, ay1, ax2, ay2 = a
    bx1, by1, bx2, by2 = b
    ix1, iy1 = max(ax1, bx1), max(ay1, by1)
    ix2, iy2 = min(ax2, bx2), min(ay2, by2)
    inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
    area_a = max(0.0, ax2 - ax1) * max(0.0, ay2 - ay1)
    area_b = max(0.0, bx2 - bx1) * max(0.0, by2 - by1)
    union = area_a + area_b - inter
    return inter / union if union else 0.0


def ap50(tp: list[int], fp: list[int], total_gt: int) -> float:
    if total_gt == 0:
        return 0.0
    cum_tp, cum_fp = [], []
    t = f = 0
    for tpi, fpi in zip(tp, fp):
        t += tpi
        f += fpi
        cum_tp.append(t)
        cum_fp.append(f)
    recall = [v / total_gt for v in cum_tp]
    precision = [cum_tp[i] / max(cum_tp[i] + cum_fp[i], 1) for i in range(len(cum_tp))]
    mrec = [0.0] + recall + [1.0]
    mpre = [0.0] + precision + [0.0]
    for i in range(len(mpre) - 2, -1, -1):
        mpre[i] = max(mpre[i], mpre[i + 1])
    score = 0.0
    for i in range(1, len(mrec)):
        if mrec[i] != mrec[i - 1]:
            score += (mrec[i] - mrec[i - 1]) * mpre[i]
    return score


def predict_potholes(
    model_path: Path,
    model_kind: str,
    image_paths: list[Path],
    imgsz: int,
    batch: int,
    chunk_size: int,
) -> tuple[list[Detection], dict]:
    model = YOLO(str(model_path))
    predictions: list[Detection] = []
    start = time.perf_counter()

    for chunk_start in range(0, len(image_paths), chunk_size):
        chunk = image_paths[chunk_start: chunk_start + chunk_size]
        results = model.predict(
            source=[str(path) for path in chunk],
            imgsz=imgsz,
            batch=batch,
            conf=0.001,
            device="cpu",
            stream=True,
            verbose=False,
        )
        for index, result in enumerate(results):
            image_id = chunk[index].stem
            for box in result.boxes:
                raw_cls = int(box.cls.item())
                if model_kind == "yolov8":
                    is_pothole = raw_cls == 1
                elif model_kind == "yolov12":
                    is_pothole = raw_cls in (0, 1)
                else:
                    is_pothole = False
                if not is_pothole:
                    continue
                x1, y1, x2, y2 = box.xyxy[0].tolist()
                predictions.append(Detection(image_id, float(box.conf.item()), (x1, y1, x2, y2)))
        del results
        gc.collect()
        print(f"  processed {min(chunk_start + len(chunk), len(image_paths))}/{len(image_paths)} images")

    elapsed = time.perf_counter() - start
    return predictions, {
        "total_seconds": elapsed,
        "images": len(image_paths),
        "seconds_per_image": elapsed / max(len(image_paths), 1),
        "images_per_second": len(image_paths) / elapsed if elapsed else 0.0,
    }


def score(ground_truth: dict[str, list[Detection]], predictions: list[Detection], conf: float) -> dict:
    sorted_predictions = sorted(predictions, key=lambda det: det.conf, reverse=True)
    total_gt = sum(len(items) for items in ground_truth.values())
    matched: dict[str, set[int]] = {}
    tp_all, fp_all = [], []
    tp_conf = fp_conf = 0

    for pred in sorted_predictions:
        gts = ground_truth.get(pred.image_id, [])
        used = matched.setdefault(pred.image_id, set())
        best_iou = 0.0
        best_index = -1
        for index, gt in enumerate(gts):
            if index in used:
                continue
            overlap = iou(pred.box, gt.box)
            if overlap > best_iou:
                best_iou = overlap
                best_index = index
        is_tp = best_iou >= 0.5 and best_index >= 0
        if is_tp:
            used.add(best_index)
            tp_all.append(1)
            fp_all.append(0)
            if pred.conf >= conf:
                tp_conf += 1
        else:
            tp_all.append(0)
            fp_all.append(1)
            if pred.conf >= conf:
                fp_conf += 1

    return {
        "ground_truth": total_gt,
        "predictions": len(predictions),
        "ap50": ap50(tp_all, fp_all, total_gt),
        "precision_at_conf": tp_conf / max(tp_conf + fp_conf, 1),
        "recall_at_conf": tp_conf / total_gt if total_gt else 0.0,
        "confidence_threshold": conf,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", default="dataset/prepared/new_pothole_all_test")
    parser.add_argument("--yolov8", default="backend/ai/weights/pothole_nano_best.pt")
    parser.add_argument("--yolov12", default="best.pt")
    parser.add_argument("--yolov12-base", default="")
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=8)
    parser.add_argument("--chunk-size", type=int, default=32)
    parser.add_argument("--conf", type=float, default=0.25)
    parser.add_argument("--out", default="reports/model_eval/new_pothole_all_test")
    args = parser.parse_args()

    dataset = Path(args.dataset)
    image_dir = dataset / "images" / "test"
    label_dir = dataset / "labels" / "test"
    image_paths = sorted(path for path in image_dir.iterdir() if path.suffix.lower() in {".jpg", ".jpeg", ".png"})
    ground_truth = {
        path.stem: read_labels(label_dir / f"{path.stem}.txt", path)
        for path in image_paths
    }

    report = {
        "dataset": str(dataset),
        "images": len(image_paths),
        "task": "pothole-only detection, IoU 0.5",
        "models": {},
    }

    models = [
        ("yolov8", Path(args.yolov8), "yolov8"),
        ("yolov12", Path(args.yolov12), "yolov12"),
    ]
    if args.yolov12_base:
        models.append(("yolov12_base", Path(args.yolov12_base), "coco_base"))

    for name, model_path, kind in models:
        print(f"Evaluating {name}: {model_path}")
        predictions, speed = predict_potholes(model_path, kind, image_paths, args.imgsz, args.batch, args.chunk_size)
        metrics = score(ground_truth, predictions, args.conf)
        report["models"][name] = {
            "path": str(model_path),
            "size_mb": model_path.stat().st_size / (1024 * 1024),
            "speed": speed,
            "metrics": metrics,
        }
        print(
            f"{name}: AP50={metrics['ap50']:.4f}, "
            f"precision={metrics['precision_at_conf']:.4f}, "
            f"recall={metrics['recall_at_conf']:.4f}, "
            f"sec/img={speed['seconds_per_image']:.4f}"
        )

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "comparison.json").write_text(json.dumps(report, indent=2))
    with (out_dir / "comparison_summary.csv").open("w", newline="") as file:
        writer = csv.writer(file)
        writer.writerow(["model", "ap50", "precision_at_conf", "recall_at_conf", "seconds_per_image", "size_mb"])
        for name, details in report["models"].items():
            metrics = details["metrics"]
            writer.writerow([
                name,
                metrics["ap50"],
                metrics["precision_at_conf"],
                metrics["recall_at_conf"],
                details["speed"]["seconds_per_image"],
                details["size_mb"],
            ])
    print(f"Saved report to {out_dir}")


if __name__ == "__main__":
    main()
