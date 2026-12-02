# Conflicts And Truth

| Conflict | Current handling |
|---|---|
| Supplied KT notes name `last.pt`, 5.26 MB, 1,708 test images, and AP50 values 69.8/47.1/20.8 with macro 45.9. | Not verified against the current integration artifact. Preserve as historical/user-provided until a matching checkpoint and evaluation log are supplied. |
| Current code uses `road_condition_yolov12n.pt`; paper files may say `best.pt`. | Current runtime truth is the code path plus PT hash. Paper artifacts are historical until matched by hash. |
| Paper/evaluation thresholds vary from runtime default. | Runtime default is 0.40; every reported metric must include split, threshold, checkpoint, and protocol. |
| One-class test YAML exists beside three-class data/run. | Keep one-class evidence separate; it cannot substantiate three-class claims. |
| Local subprocess, standalone FastAPI, and AWS webhook paths coexist. | Document them as deployment variants; verify which one is active in each environment. |
| YOLOv8n is referenced historically. | No current YOLOv8n `.pt` checkpoint was found at the referenced path; do not claim a reproducible baseline. |

When a conflict is resolved, update this file and `PROJECT_FACTS.json` with the evidence path and hash.
