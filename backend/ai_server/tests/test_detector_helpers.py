from app.detector import RoadConditionDetector, _iou, _severity


def _detection(label: str, confidence: float = 0.9, area: float = 0.05) -> dict:
    return {
        "class_id": 0,
        "label": label,
        "confidence": confidence,
        "box": {"x1": 10, "y1": 10, "x2": 60, "y2": 60, "width": 50, "height": 50},
        "normalized_area": area,
    }


def test_iou_returns_expected_overlap() -> None:
    assert _iou([0, 0, 10, 10], [0, 0, 10, 10]) == 1
    assert _iou([0, 0, 10, 10], [20, 20, 30, 30]) == 0


def test_video_tracking_reuses_a_matching_track() -> None:
    tracks = []
    first = [_detection("pothole")]
    RoadConditionDetector.assign_tracks(tracks, first, frame_index=0)
    second = [_detection("pothole")]
    RoadConditionDetector.assign_tracks(tracks, second, frame_index=3)
    assert len(tracks) == 1
    assert first[0]["track_id"] == second[0]["track_id"]


def test_visual_severity_counts_road_classes() -> None:
    result = _severity([_detection("pothole"), _detection("crack"), _detection("unrelated")])
    assert result["pothole_count"] == 1
    assert result["crack_count"] == 1
    assert result["unpaved_or_heavy_damage_count"] == 0
    assert result["severity_level"] != "none"
