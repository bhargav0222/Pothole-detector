# Data And ML

The current three-class model uses `pothole`, `crack`, and `unpaved_or_heavy_damage`. The checked training log records 10,784 training images, 3,221 validation images, 7,252 validation instances, 640-pixel input, 50 epochs, pretrained initialization, AdamW, and AMP. Ultralytics reported fused inference complexity of 6.3 GFLOPs.

Training augmentation settings recorded in `args.yaml` include mosaic, horizontal flip, scale, translation, HSV changes, RandAugment, erasing, and low-probability blur/median blur/grayscale/CLAHE. These are documented as configured behavior, not as a guarantee of robustness outside the evaluated data.

The repository also contains `dataset/prepared/new_pothole_all_test/data.yaml`, which is a one-class `pothole` test artifact. It must not be used as evidence for three-class results. Mixed box/segment warnings in the training log show that boxes were used and segments removed for that run.

The training log reports class validation AP50 values of 0.775 pothole, 0.495 crack, and 0.279 unpaved/heavy damage for the logged run. Cite the log and exact run before reusing these numbers in a paper.
