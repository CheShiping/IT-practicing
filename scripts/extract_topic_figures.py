# -*- coding: utf-8 -*-
"""从专项册扫描页按「纵向条带」裁图，写入 public/figures。

专项册是纯图片扫描件，没有文本层，无法按图注定位；改为人工指定每张图的
纵向范围（页码 + y 起止比例），脚本在该条带内做墨迹包围盒收紧，再把左右
白边裁掉。输出 webp，尺寸写回数据 JSON。

用法：
    python scripts/extract_topic_figures.py --pdf docx/题库/简答题专顶.pdf \
        --spec build/pilot/fig-spec.json
"""
import argparse
import json
import os

import numpy as np
import pymupdf
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DPI = 200
MAX_W = 1200
PAD = 10


def ink_bbox(arr: np.ndarray, x0: int, x1: int, y0: int, y1: int):
    """在给定区域内收紧到墨迹包围盒。arr 为灰度二维数组。"""
    sub = arr[y0:y1, x0:x1]
    mask = sub < 200
    if not mask.any():
        return None
    rows = np.where(mask.any(axis=1))[0]
    cols = np.where(mask.any(axis=0))[0]
    return (
        x0 + cols[0],
        y0 + rows[0],
        x0 + cols[-1] + 1,
        y0 + rows[-1] + 1,
    )


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pdf", required=True)
    ap.add_argument("--spec", required=True)
    args = ap.parse_args()

    with open(os.path.join(ROOT, args.spec), encoding="utf-8") as f:
        spec = json.load(f)

    pdf = pymupdf.open(os.path.join(ROOT, args.pdf))
    out_dir = os.path.join(ROOT, "public/figures")
    os.makedirs(out_dir, exist_ok=True)

    report = []
    for item in spec["figures"]:
        page = pdf[item["page"]]
        pix = page.get_pixmap(dpi=DPI)
        img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
        arr = np.asarray(img.convert("L"))
        h, w = arr.shape

        # 条带：优先用像素区间 px=[y0,y1]（自动检测出来的图形块），否则用比例
        if item.get("px"):
            pad = item.get("pad", 0)
            y0px, y1px = item["px"][0] - pad, item["px"][1] + pad
        else:
            y0px, y1px = int(item["y0"] * h), int(item["y1"] * h)
        box = ink_bbox(
            arr,
            int(item.get("x0", 0.05) * w),
            int(item.get("x1", 0.97) * w),
            y0px,
            y1px,
        )
        if box is None:
            report.append({"name": item["name"], "error": "条带内无墨迹"})
            continue

        bx0, by0, bx1, by1 = box
        bx0 = max(0, bx0 - PAD)
        by0 = max(0, by0 - PAD)
        bx1 = min(w, bx1 + PAD)
        by1 = min(h, by1 + PAD)
        crop = img.crop((bx0, by0, bx1, by1))

        if crop.width > MAX_W:
            ratio = MAX_W / crop.width
            crop = crop.resize((MAX_W, round(crop.height * ratio)), Image.LANCZOS)

        name = item["name"] + ".webp"
        crop.save(os.path.join(out_dir, name), "WEBP", quality=88, method=6)
        report.append(
            {
                "name": name,
                "src": f"figures/{name}",
                "w": crop.width,
                "h": crop.height,
                "page": item["page"] + 1,
                "caption": item["caption"],
                "box": [int(bx0), int(by0), int(bx1), int(by1)],
                "kb": round(os.path.getsize(os.path.join(out_dir, name)) / 1024, 1),
            }
        )

    print(json.dumps(report, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
