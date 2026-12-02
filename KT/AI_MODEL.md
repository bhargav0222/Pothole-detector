# AI Model

## Current artifacts
The primary current checkpoint is `backend/ai/weights/road_condition_yolov12n.pt` (5,518,746 bytes; SHA-256 `ECFC50C74C84F2C0ECAD059AC1A7576E958FFDE6DB4D825A7E7872AB0471E79A`). The ONNX export is `backend/ai/weights/road_condition_yolov12n.onnx` (10,519,163 bytes; SHA-256 `AFC3DA9292A313802547C0B726FF40D00C4D135B8633F5890A22A1278DF462C4`). AWS package `active.pt` copies have the same PT hash.

## Architecture evidence
The logged model summary has 2,568,633 parameters before fusion and 2,557,313 after fusion, 6.3 GFLOPs fused. The layer listing includes C3k2, A2C2f, upsampling/concatenation, and a three-scale Detect head. Describe these as observed implementation components; do not claim undocumented internal theory.

## Training evidence
The run used pretrained weights, 50 epochs, AdamW, `imgsz: 640`, AMP, and the three-class data YAML. The local runtime confidence default is 0.40. Paper metrics using a different threshold or split must be labelled separately.

Historical `last.pt`, `best.pt`, `pothole_nano_best.pt`, and paper-specific metrics may refer to earlier copies or experiments. Confirm their hash and run before calling any one of them the current model.
