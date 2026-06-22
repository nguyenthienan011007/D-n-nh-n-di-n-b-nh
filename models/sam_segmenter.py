

import os
import numpy as np
from PIL import Image

CHECKPOINT_PATH = os.path.join(os.path.dirname(__file__), "weights", "sam_vit_b_01ec64.pth")
MODEL_TYPE = "vit_b"
DEVICE = "cuda"

NMS_IOU_THRESHOLD = 0.7


def _mask_iou(mask_a, mask_b):
    intersection = np.logical_and(mask_a, mask_b).sum()
    union = np.logical_or(mask_a, mask_b).sum()
    if union == 0:
        return 0.0
    return intersection / union


def _bbox_contains_ratio(inner_bbox, outer_bbox):
    ix, iy, iw, ih = inner_bbox
    ox, oy, ow, oh = outer_bbox
    x1 = max(ix, ox)
    y1 = max(iy, oy)
    x2 = min(ix + iw, ox + ow)
    y2 = min(iy + ih, oy + oh)
    overlap_w = max(0, x2 - x1)
    overlap_h = max(0, y2 - y1)
    overlap_area = overlap_w * overlap_h
    inner_area = iw * ih
    if inner_area == 0:
        return 0.0
    return overlap_area / inner_area


def _bbox_center_distance_ratio(bbox_a, bbox_b):
    
    ax, ay, aw, ah = bbox_a
    bx, by, bw, bh = bbox_b

    
    cx_a, cy_a = ax + aw / 2, ay + ah / 2
    cx_b, cy_b = bx + bw / 2, by + bh / 2
    dist = ((cx_a - cx_b) ** 2 + (cy_a - cy_b) ** 2) ** 0.5

    
    diag_a = (aw ** 2 + ah ** 2) ** 0.5
    diag_b = (bw ** 2 + bh ** 2) ** 0.5
    ref_diag = max(diag_a, diag_b)

    if ref_diag == 0:
        return 0.0
    return dist / ref_diag


def filter_overlapping_masks(masks, max_area_ratio_diff=8.0):
    
    if len(masks) == 0:
        return []

    sorted_masks = sorted(masks, key=lambda m: m["area"], reverse=True)

    kept = []
    for candidate in sorted_masks:
        is_duplicate = False
        for kept_mask in kept:
            iou = _mask_iou(candidate["segmentation"], kept_mask["segmentation"])
            contains_ratio = _bbox_contains_ratio(candidate["bbox"], kept_mask["bbox"])
            center_dist_ratio = _bbox_center_distance_ratio(
                candidate["bbox"], kept_mask["bbox"]
            )

            larger = max(candidate["area"], kept_mask["area"])
            smaller = min(candidate["area"], kept_mask["area"])
            area_ratio = larger / smaller
            similar_size = area_ratio <= max_area_ratio_diff

            
            close_center = (center_dist_ratio < 0.8) and (area_ratio < 2)

            spatially_overlapping = (
                iou > NMS_IOU_THRESHOLD
                or contains_ratio > 0.5
                or close_center
            )

            if spatially_overlapping and similar_size:
                is_duplicate = True
                break

        if not is_duplicate:
            kept.append(candidate)

    return kept


class SAMSegmenter:
    def __init__(self, checkpoint_path=CHECKPOINT_PATH, model_type=MODEL_TYPE, device=DEVICE):
        if not os.path.exists(checkpoint_path):
            raise FileNotFoundError(
                f"Không tìm thấy SAM checkpoint tại '{checkpoint_path}'.\n"
                f"Hãy tải về từ: https://github.com/facebookresearch/segment-anything#model-checkpoints\n"
                f"rồi đặt vào: models/weights/"
            )

        from segment_anything import sam_model_registry, SamAutomaticMaskGenerator

        self.sam = sam_model_registry[model_type](checkpoint=checkpoint_path)
        self.sam.to(device=device)
        self.mask_generator = SamAutomaticMaskGenerator(
            self.sam,
            points_per_side=24,
            pred_iou_thresh=0.92,
            stability_score_thresh=0.95,
            min_mask_region_area=2500,
        )

    def segment(self, image_path, min_area_ratio=0.005, max_area_ratio=0.7):
        image = Image.open(image_path).convert("RGB")
        image_np = np.array(image)
        h, w = image_np.shape[:2]
        total_area = h * w

        raw_masks = self.mask_generator.generate(image_np)
        masks = filter_overlapping_masks(raw_masks)

        results = []
        for m in masks:
            area_ratio = m["area"] / total_area
            if area_ratio < min_area_ratio or area_ratio > max_area_ratio:
                continue

            x, y, bw, bh = m["bbox"]
            crop = image.crop((x, y, x + bw, y + bh))

            results.append({
                "bbox": {
                    "x": round(x / w * 100, 2),
                    "y": round(y / h * 100, 2),
                    "w": round(bw / w * 100, 2),
                    "h": round(bh / h * 100, 2),
                },
                "mask": m["segmentation"],
                "crop_image": crop,
                "area_ratio": area_ratio,
            })

        results.sort(key=lambda r: r["area_ratio"], reverse=True)
        return results