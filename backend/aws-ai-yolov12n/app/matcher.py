"r&""Feature matching pipeline using SuperPoint and LightGlue for pothole image deduplication."""
from __future__ import annotations

import logging
import threading
from typing import Any

import cv2
import numpy as np
import torch

logger = logging.getLogger("pothole_matcher")


class RoadImageMatcher:
    """Extracts features using SuperPoint and matches them using LightGlue to determine
    whether two road images represent the exact same pothole/defect.
    """

    def __init__(self, device: str | None = None) -> None:
        self._lock = threading.RLock()
        self.device = device or ("cuda" if torch.cuda.is_available() else "cpu")
        self._extractor = None
        self._matcher = None
        self._initialized = False
        self._init_failed = False

    def _ensure_models(self) -> bool:
        if self._initialized:
            return True
        if self._init_failed:
            return False

        with self._lock:
            if self._initialized:
                return True
            try:
                from lightglue import LightGlue, SuperPoint

                logger.info(f"Initializing SuperPoint + LightGlue on {self.device}...")
                self._extractor = SuperPoint(max_num_keypoints=512).eval().to(self.device)
                self._matcher = LightGlue(features="superpoint").eval().to(self.device)
                self._initialized = True
                logger.info("SuperPoint + LightGlue successfully initialized.")
                return True
            except Exception as exc:
                logger.warning(f"SuperPoint/LightGlue initialization failed ({exc}). Falling back to ORB/RANSAC.")
                self._init_failed = True
                return False

    def match_numpy_images(self, image_a: np.ndarray, image_b: np.ndarray, min_matches: int = 15, min_score: float = 0.50) -> dict[str, Any]:
        """Compares two BGR/RGB numpy images and returns match metrics and duplicate status."""
        if self._ensure_models():
            try:
                return self._match_lightglue(image_a, image_b, min_matches, min_score)
            except Exception as exc:
                logger.warning(f"LightGlue inference error: {exc}. Using ORB fallback.")

        return self._match_orb_fallback(image_a, image_b, min_matches, min_score)

    def _match_lightglue(self, image_a: np.ndarray, image_b: np.ndarray, min_matches: int, min_score: float) -> dict[str, Any]:
        from lightglue.utils import numpy_image_to_torch, rbd

        h_a, w_a = image_a.shape[:2]
        h_b, w_b = image_b.shape[:2]
        max_dim = 512

        proc_a = image_a
        proc_b = image_b
        if max(h_a, w_a) > max_dim:
            scale_a = max_dim / max(h_a, w_a)
            proc_a = cv2.resize(image_a, (int(w_a * scale_a), int(h_a * scale_a)))
        if max(h_b, w_b) > max_dim:
            scale_b = max_dim / max(h_b, w_b)
            proc_b = cv2.resize(image_b, (int(w_b * scale_b), int(h_b * scale_b)))

        if len(proc_a.shape) == 3 and proc_a.shape[2] == 3:
            proc_a = cv2.cvtColor(proc_a, cv2.COLOR_BGR2RGB)
        if len(proc_b.shape) == 3 and proc_b.shape[2] == 3:
            proc_b = cv2.cvtColor(proc_b, cv2.COLOR_BGR2RGB)

        tensor_a = numpy_image_to_torch(proc_a).to(self.device)
        tensor_b = numpy_image_to_torch(proc_b).to(self.device)

        with torch.inference_mode():
            feats_a = self._extractor.extract(tensor_a)
            feats_b = self._extractor.extract(tensor_b)
            output = self._matcher({"image0": feats_a, "image1": feats_b})
            feats_a, feats_b, output = [rbd(x) for x in [feats_a, feats_b, output]]

        matches = output["matches"]
        scores = output["scores"]
        num_matches = len(matches)
        keypoints_a = len(feats_a["keypoints"])
        keypoints_b = len(feats_b["keypoints"])

        mean_score = float(scores.mean().item()) if num_matches > 0 else 0.0

        inliers_count = num_matches
        if num_matches >= 8:
            pts_a = feats_a["keypoints"][matches[:, 0]].detach().cpu().numpy()
            pts_b = feats_b["keypoints"][matches[:, 1]].detach().cpu().numpy()
            _, mask = cv2.findHomography(pts_a, pts_b, cv2.RANSAC, 5.0)
            if mask is not None:
                inliers_count = int(mask.sum())

        # Aggressively release PyTorch graph tensors to prevent Linux OOM on 1GB instances
        del tensor_a, tensor_b, feats_a, feats_b, output
        import gc
        gc.collect()

        is_duplicate = (inliers_count >= min_matches) and (mean_score >= min_score)

        return {
            "engine": "superpoint_lightglue",
            "is_duplicate": bool(is_duplicate),
            "num_matches": int(num_matches),
            "inliers_count": int(inliers_count),
            "match_score": round(mean_score, 4),
            "keypoints_a": int(keypoints_a),
            "keypoints_b": int(keypoints_b),
            "thresholds": {
                "min_matches": min_matches,
                "min_score": min_score,
            },
        }

    def _match_orb_fallback(self, image_a: np.ndarray, image_b: np.ndarray, min_matches: int, min_score: float) -> dict[str, Any]:
        gray_a = cv2.cvtColor(image_a, cv2.COLOR_BGR2GRAY) if len(image_a.shape) == 3 else image_a
        gray_b = cv2.cvtColor(image_b, cv2.COLOR_BGR2GRAY) if len(image_b.shape) == 3 else image_b

        orb = cv2.ORB_create(nfeatures=1000)
        kp_a, des_a = orb.detectAndCompute(gray_a, None)
        kp_b, des_b = orb.detectAndCompute(gray_b, None)

        if des_a is None or des_b is None or len(kp_a) < 8 or len(kp_b) < 8:
            return {
                "engine": "orb_fallback",
                "is_duplicate": False,
                "num_matches": 0,
                "inliers_count": 0,
                "match_score": 0.0,
                "keypoints_a": len(kp_a) if kp_a else 0,
                "keypoints_b": len(kp_b) if kp_b else 0,
                "thresholds": {"min_matches": min_matches, "min_score": min_score},
            }

        bf = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=False)
        raw_matches = bf.knnMatch(des_a, des_b, k=2)

        good = []
        for m_pair in raw_matches:
            if len(m_pair) == 2:
                m, n = m_pair
                if m.distance < 0.75 * n.distance:
                    good.append(m)

        inliers = 0
        if len(good) >= 8:
            src_pts = np.float32([kp_a[m.queryIdx].pt for m in good]).reshape(-1, 1, 2)
            dst_pts = np.float32([kp_b[m.trainIdx].pt for m in good]).reshape(-1, 1, 2)
            _, mask = cv2.findHomography(src_pts, dst_pts, cv2.RANSAC, 5.0)
            if mask is not None:
                inliers = int(mask.sum())

        score = inliers / max(1, min(len(kp_a), len(kp_b)))
        is_dup = (inliers >= min_matches) and (score >= min_score * 0.3)

        return {
            "engine": "orb_fallback",
            "is_duplicate": bool(is_dup),
            "num_matches": len(good),
            "inliers_count": inliers,
            "match_score": round(min(1.0, score), 4),
            "keypoints_a": len(kp_a),
            "keypoints_b": len(kp_b),
            "thresholds": {"min_matches": min_matches, "min_score": min_score},
        }


matcher = RoadImageMatcher()
