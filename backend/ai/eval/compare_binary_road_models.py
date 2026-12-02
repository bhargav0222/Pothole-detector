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


CLASS_NAMES = {0: "pothole_or_crack", 1: "unpaved_or_heavy_damage"}


@dataclass
class Detection:
    image_id: str
    cls: int
    conf: float
    box: tuple[float, float, float, float]


def read_yolo_label(label_path: Path, image_path: Path) -> list[Detection]:
    if not label_path.exists():
        return []

    with Image.open(image_path) as img:
        width, height = img.size

    detections: list[Detection] = []
    for line in label_path.read_text().splitlines():
        parts = line.strip().split()
        if len(parts) < 5:
            continue

        raw_cls = int(float(parts[0]))
        mapped_cls = 0 if raw_cls in (0, 1) else 1 if raw_cls == 2 else None
        if mapped_cls is None:
            continue

        x, y, w, h = map(float, parts[1:5])
        x1 = (x - w / 2) * width
        y1 = (y - h / 2) * height
        x2 = (x + w / 2) * width
        y2 = (y + h / 2) * height
        detections.append(Detection(image_path.stem, mapped_cls, 1.0, (x1, y1, x2, y2)))
    return detections


def box_iou(a: tuple[float, float, float, float], b: tuple[float, float, float, float]) -> float:
    ax1, ay1, ax2, ay2 = a
    bx1, by1, bx2, by2 = b
    ix1 = max(ax1, bx1)
    iy1 = max(ay1, by1)
    ix2 = min(ax2, bx2)
    iy2 = min(ay2, by2)
    iw = max(0.0, ix2 - ix1)
    ih = max(0.0, iy2 - iy1)
    inter = iw * ih
    area_a = max(0.0, ax2 - ax1) * max(0.0, ay2 - ay1)
    area_b = max(0.0, bx2 - bx1) * max(0.0, by2 - by1)
    union = area_a + area_b - inter
    return inter / union if union else 0.0


def average_precision(tp: list[int], fp: list[int], total_gt: int) -> float:
    if total_gt == 0:
        return 0.0

    cum_tp = []
    cum_fp = []
    t = 0
    f = 0
    for tpi, fpi in zip(tp, fp):
        t += tpi
        f += fpi
        cum_tp.append(t)
        cum_fp.append(f)

    recall = [value / total_gt for value in cum_tp]
    precision = [
        cum_tp[i] / max(cum_tp[i] + cum_fp[i], 1)
        for i in range(len(cum_tp))
    ]

    # VOC-style precision envelope integrated over all recall changes.
    mrec = [0.0] + recall + [1.0]
    mpre = [0.0] + precision + [0.0]
    for i in range(len(mpre) - 2, -1, -1):
        mpre[i] = max(mpre[i], mpre[i + 1])

    ap = 0.0
    for i in range(1, len(mrec)):
        if mrec[i] != mrec[i - 1]:
            ap += (mrec[i] - mrec[i - 1]) * mpre[i]
    return ap


def score_predictions(
    ground_truth: dict[str, list[Detection]],
    predictions: list[Detection],
    iou_threshold: float,
    conf_threshold: float,
) -> dict:
    by_class = {}
    for cls in CLASS_NAMES:
        gt_for_class = {
            image_id: [det for det in detections if det.cls == cls]
            for image_id, detections in ground_truth.items()
        }
        total_gt = sum(len(items) for items in gt_for_class.values())
        pred_for_class = sorted(
            [det for det in predictions if det.cls == cls],
            key=lambda det: det.conf,
            reverse=True,
        )

        matched: dict[str, set[int]] = {}
        tp_all: list[int] = []
        fp_all: list[int] = []
        tp_at_conf = 0
        fp_at_conf = 0

        for pred in pred_for_class:
            gts = gt_for_class.get(pred.image_id, [])
            best_iou = 0.0
            best_index = -1
            used = matched.setdefault(pred.image_id, set())
            for index, gt in enumerate(gts):
                if index in used:
                    continue
                iou = box_iou(pred.box, gt.box)
                if iou > best_iou:
                    best_iou = iou
                    best_index = index

            is_tp = best_iou >= iou_threshold and best_index >= 0
            if is_tp:
                used.add(best_index)
                tp_all.append(1)
                fp_all.append(0)
                if pred.conf >= conf_threshold:
                    tp_at_conf += 1
            else:
                tp_all.append(0)
                fp_all.append(1)
                if pred.conf >= conf_threshold:
                    fp_at_conf += 1

        recall = tp_at_conf / total_gt if total_gt else 0.0
        precision = tp_at_conf / max(tp_at_conf + fp_at_conf, 1)
        by_class[CLASS_NAMES[cls]] = {
            "ground_truth": total_gt,
            "predictions": len(pred_for_class),
            "precision_at_conf": precision,
            "recall_at_conf": recall,
            "ap50": average_precision(tp_all, fp_all, total_gt),
        }

    macro_ap50 = sum(item["ap50"] for item in by_class.values()) / len(by_class)
    macro_precision = sum(item["precision_at_conf"] for item in by_class.values()) / len(by_class)
    macro_recall = sum(item["recall_at_conf"] for item in by_class.values()) / len(by_class)
    return {
        "macro_ap50": macro_ap50,
        "macro_precision_at_conf": macro_precision,
        "macro_recall_at_conf": macro_recall,
        "classes": by_class,
    }


def predict_mapped(
    model_path: Path,
    image_paths: list[Path],
    model_kind: str,
    imgsz: int,
    batch: int,
    conf: float,
    chunk_size: int,
) -> tuple[list[Detection], dict]:
    model = YOLO(str(model_path))
    predictions: list[Detection] = []
    start = time.perf_counter()
    for chunk_start in range(0, len(image_paths), chunk_size):
        chunk_paths = image_paths[chunk_start: chunk_start + chunk_size]
        results = model.predict(
            source=[str(path) for path in chunk_paths],
            imgsz=imgsz,
            batch=batch,
            conf=0.001,
            device="cpu",
            verbose=False,
            stream=True,
        )
        for index, result in enumerate(results):
            image_id = chunk_paths[index].stem
            for box in result.boxes:
                raw_cls = int(box.cls.item())
                if model_kind == "yolov8":
                    mapped_cls = 0 if raw_cls == 1 else 1 if raw_cls == 2 else None
                else:
                    mapped_cls = 0 if raw_cls in (0, 1) else 1 if raw_cls == 2 else None
                if mapped_cls is None:
                    continue

                x1, y1, x2, y2 = box.xyxy[0].tolist()
                predictions.append(
                    Detection(image_id, mapped_cls, float(box.conf.item()), (x1, y1, x2, y2))
                )
        del results
        gc.collect()
        print(
            f"  processed {min(chunk_start + len(chunk_paths), len(image_paths))}/"
            f"{len(image_paths)} images"
            )

    elapsed = time.perf_counter() - start
    speed = {
        "total_seconds": elapsed,
        "images": len(image_paths),
        "seconds_per_image": elapsed / max(len(image_paths), 1),
        "images_per_second": len(image_paths) / elapsed if elapsed else 0.0,
        "conf_for_precision_recall": conf,
    }
    return predictions, speed


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", default="dataset/prepared/road_condition_three_class_yolov12")
    parser.add_argument("--split", default="test", choices=["train", "val", "test"])
    parser.add_argument("--yolov8", default="backend/ai/weights/pothole_nano_best.pt")
    parser.add_argument("--yolov12", default="best.pt")
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=4)
    parser.add_argument("--chunk-size", type=int, default=64)
    parser.add_argument("--conf", type=float, default=0.25)
    parser.add_argument("--max-images", type=int, default=0)
    parser.add_argument("--out", default="reports/model_eval/binary_road_condition_comparison")
    args = parser.parse_args()

    dataset = Path(args.dataset)
    image_dir = dataset / "images" / args.split
    label_dir = dataset / "labels" / args.split
    image_paths = sorted(
        path for path in image_dir.iterdir()
        if path.suffix.lower() in {".jpg", ".jpeg", ".png", ".bmp", ".webp"}
    )
    if args.max_images:
        image_paths = image_paths[: args.max_images]

    ground_truth = {
        path.stem: read_yolo_label(label_dir / f"{path.stem}.txt", path)
        for path in image_paths
    }

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    report = {
        "dataset": str(dataset),
        "split": args.split,
        "images": len(image_paths),
        "imgsz": args.imgsz,
        "mapping": {
            "ground_truth": "dataset classes 0(pothole) and 1(crack) -> pothole_or_crack; 2 -> unpaved_or_heavy_damage",
            "yolov8": "model class 1(pothole) -> pothole_or_crack; class 2(unpaved) -> unpaved_or_heavy_damage; class 0(speed_bump) ignored",
            "yolov12": "model classes 0(pothole) and 1(crack) -> pothole_or_crack; class 2 -> unpaved_or_heavy_damage",
        },
        "models": {},
    }

    for name, model_path, kind in [
        ("yolov8", Path(args.yolov8), "yolov8"),
        ("yolov12", Path(args.yolov12), "yolov12"),
    ]:
        print(f"Evaluating {name}: {model_path}")
        predictions, speed = predict_mapped(
            model_path,
            image_paths,
            kind,
            args.imgsz,
            args.batch,
            args.conf,
            args.chunk_size,
        )
        scores = score_predictions(ground_truth, predictions, iou_threshold=0.5, conf_threshold=args.conf)
        report["models"][name] = {
            "path": str(model_path),
            "size_mb": model_path.stat().st_size / (1024 * 1024),
            "speed": speed,
            "scores": scores,
        }
        print(
            f"{name}: mAP50={scores['macro_ap50']:.4f}, "
            f"precision={scores['macro_precision_at_conf']:.4f}, "
            f"recall={scores['macro_recall_at_conf']:.4f}, "
            f"sec/img={speed['seconds_per_image']:.4f}"
        )

    (out_dir / "comparison.json").write_text(json.dumps(report, indent=2))
    with (out_dir / "comparison_summary.csv").open("w", newline="") as file:
        writer = csv.writer(file)
        writer.writerow(["model", "macro_ap50", "precision_at_conf", "recall_at_conf", "seconds_per_image", "size_mb"])
        for name, details in report["models"].items():
            scores = details["scores"]
            speed = details["speed"]
            writer.writerow([
                name,
                scores["macro_ap50"],
                scores["macro_precision_at_conf"],
                scores["macro_recall_at_conf"],
                speed["seconds_per_image"],
                details["size_mb"],
            ])

    print(f"Saved report to {out_dir}")


if __name__ == "__main__":
    main()
