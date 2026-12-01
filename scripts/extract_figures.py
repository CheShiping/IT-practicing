# -*- coding: utf-8 -*-
"""从扫描版 PDF 中按图注定位，裁出题目配图，写入 public/figures。

图号统一成「章-序」：图3-37 / 图337 / 图3 37 都归一到 3-37。

用法：
    python scripts/extract_figures.py            # 重新生成
    python scripts/extract_figures.py --dry-run  # 只打印定位结果
"""
import json
import os
import re
import sys

import numpy as np
import pymupdf
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PDF = os.path.join(ROOT, "docx/题库/江西库课必刷2000题计算机.pdf")
CH = os.path.join(ROOT, "public/data/chapters")
OUT = os.path.join(ROOT, "public/figures")
DPI = 200
SCALE = DPI / 72
MAX_W = 1400

FIG = re.compile(r"图\s?(\d[\d\s\-－—]*)")


def caption_of(text):
    """图注归一：图3 37 / 图3-37 -> 图3-37。"""
    m = re.match(r"图\s*(\d+)\s*[-－—]?\s*(\d+)", text)
    return f"图{m.group(1)}-{m.group(2)}" if m else text


def block_text(b):
    return "".join(s["text"] for l in b["lines"] for s in l["spans"]).strip()


def canon(digits):
    d = re.sub(r"\D", "", digits)
    if len(d) < 2:
        return None
    return f"{d[0]}-{d[1:]}"


def fig_ids(text):
    out = []
    for m in FIG.finditer(text):
        c = canon(m.group(1))
        if c and c not in out:
            out.append(c)
    return out


def locate(doc, q):
    ids = fig_ids(q.get("stem", ""))
    if not ids:
        return None
    page = q.get("source", {}).get("page") or 0
    for pid in ids:
        for off in (0, -1, 1, -2, 2):
            pno = page + off - 1
            if not (0 <= pno < len(doc)):
                continue
            p = doc[pno]
            blocks = [b for b in p.get_text("dict")["blocks"] if b["type"] == 0]
            cap = None
            for b in blocks:
                t = block_text(b)
                if not t.startswith("图") or len(t) > 16:
                    continue
                if pid in fig_ids(t):
                    cap = b
                    break
            if not cap:
                continue
            stem = None
            for b in blocks:
                if b is cap:
                    continue
                if pid in fig_ids(block_text(b)):
                    stem = b
                    break
            if stem is None:
                above = [b for b in blocks if b["bbox"][3] <= cap["bbox"][1]]
                stem = max(above, key=lambda b: b["bbox"][3]) if above else None
            return pno, cap, stem
    return None


def _blocks(page):
    return [b for b in page.get_text("dict")["blocks"] if b["type"] == 0 and block_text(b)]


def top_of_figure(page, cap, stem, ink):
    """确定图区上边界（pt）。"""
    cap_top = cap["bbox"][1]
    if not stem:
        # 无题干块：从图注向上找 >=6pt 白带
        y = int(cap_top * SCALE)
        limit = max(0, y - int(250 * SCALE))
        run = 0
        for yy in range(y, limit, -1):
            if not ink[yy].any():
                run += 1
                if run >= int(6 * SCALE):
                    return (yy + run) / SCALE - 2
            else:
                run = 0
        return max(0, cap_top - 200)

    top = stem["bbox"][3] + 2
    # 题干续行：紧贴其下、以句末标点收尾的短行
    cand = [b for b in _blocks(page)
            if top - 1 <= b["bbox"][1] <= top + 8
            and re.search(r"[\u4e00-\u9fff]{3,}[。？！：]$", block_text(b))]
    if cand:
        return min(cand, key=lambda b: b["bbox"][1])["bbox"][3] + 2

    # 图就在题干行内（垂直间距很小），或题干块吞掉了图上沿（下方立刻有墨迹）
    if cap_top - stem["bbox"][3] < 26:
        return max(0, stem["bbox"][1] - 2)
    probe = ink[int(top * SCALE):int((top + 4) * SCALE)]
    if probe.size and probe.mean() > 0.12:
        return max(0, stem["bbox"][1] - 2)
    return top


def crop(doc, pno, cap, stem, ink=None):
    page = doc[pno]
    pix = page.get_pixmap(dpi=DPI, colorspace=pymupdf.csGRAY)
    arr = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width)
    ink = arr < 200

    top_pt = top_of_figure(page, cap, stem, ink)
    y0 = max(0, int(top_pt * SCALE))
    y1 = min(arr.shape[0], int((cap["bbox"][3] + 3) * SCALE))
    if y1 - y0 < 40:
        return None
    band = ink[y0:y1]
    rows = np.where(band.any(axis=1))[0]
    cols = np.where(band.any(axis=0))[0]
    if len(rows) == 0 or len(cols) == 0:
        return None
    x0, x1 = max(0, cols[0] - 8), min(arr.shape[1], cols[-1] + 8)
    yy0, yy1 = y0 + rows[0] - 8, y0 + rows[-1] + 8
    return arr[max(0, yy0):yy1, x0:x1]


# 自动定位失败的个别题：手工框定（页号, Rect）
MANUAL = {
    "ch3-w-blank-9": (108, (44, 73, 549, 136), "图3-27(a)(b)"),
}


def crop_rect(doc, pno, rect):
    page = doc[pno - 1]
    pix = page.get_pixmap(dpi=DPI, clip=pymupdf.Rect(*rect), colorspace=pymupdf.csGRAY)
    arr = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width)
    ink = arr < 200
    rows = np.where(ink.any(axis=1))[0]
    cols = np.where(ink.any(axis=0))[0]
    if len(rows) == 0 or len(cols) == 0:
        return None
    return arr[max(0, rows[0] - 6):rows[-1] + 6, max(0, cols[0] - 6):cols[-1] + 6]


def main():
    dry = "--dry-run" in sys.argv
    doc = pymupdf.open(PDF)
    os.makedirs(OUT, exist_ok=True)
    index, done, skipped = {}, [], []
    reused = {}

    for f in sorted(os.listdir(CH)):
        path = os.path.join(CH, f)
        data = json.load(open(path, encoding="utf-8"))
        changed = False
        for q in data["questions"]:
            if q["id"] in MANUAL:
                pno, rect, cap_text = MANUAL[q["id"]]
                img = crop_rect(doc, pno, rect)
                if img is None:
                    skipped.append((q["id"], "手工区域为空"))
                    continue
                name = f"{q['id']}.webp"
                h, w = img.shape
                pil = Image.fromarray(img)
                if w > MAX_W:
                    pil = pil.resize((MAX_W, round(h * MAX_W / w)), Image.LANCZOS)
                if not dry:
                    pil.save(os.path.join(OUT, name), "WEBP", quality=82, method=6)
                index[q["id"]] = {"src": f"figures/{name}", "caption": cap_text,
                                  "page": pno, "w": pil.width, "h": pil.height}
                q["figure"] = index[q["id"]]
                changed = True
                done.append((q["id"], pno, pil.width, pil.height))
                continue
            hit = locate(doc, q)
            if not hit:
                if fig_ids(q.get("stem", "")):
                    skipped.append((q["id"], "未定位到图注"))
                continue
            pno, cap, stem = hit
            key = (pno, round(cap["bbox"][1]))
            if key in reused:
                q["figure"] = dict(reused[key])
                changed = True
                done.append((q["id"], pno + 1, q["figure"]["w"], q["figure"]["h"]))
                continue
            img = crop(doc, pno, cap, stem)
            if img is None or img.size < 12000:
                skipped.append((q["id"], "裁切区域过小"))
                continue
            name = f"{q['id']}.webp"
            h, w = img.shape
            pil = Image.fromarray(img)
            if w > MAX_W:
                pil = pil.resize((MAX_W, round(h * MAX_W / w)), Image.LANCZOS)
            if not dry:
                pil.save(os.path.join(OUT, name), "WEBP", quality=82, method=6)
            index[q["id"]] = {
                "src": f"figures/{name}",
                "caption": caption_of(block_text(cap)),
                "page": pno + 1,
                "w": pil.width,
                "h": pil.height,
            }
            q["figure"] = index[q["id"]]
            reused[key] = index[q["id"]]
            changed = True
            done.append((q["id"], pno + 1, pil.width, pil.height))
        if changed and not dry:
            with open(path, "w", encoding="utf-8", newline="") as fh:
                json.dump(data, fh, ensure_ascii=False, separators=(",", ":"))

    if not dry:
        json.dump(index, open(os.path.join(OUT, "index.json"), "w", encoding="utf-8"),
                  ensure_ascii=False, indent=2)

    print(f"配图 {len(done)} 题，跳过 {len(skipped)} 题")
    for qid, pno, w, h in done:
        print(f"  OK  {qid:28s} p{pno:<4} {w}x{h}")
    for qid, why in skipped:
        print(f"  --  {qid:28s} {why}")


if __name__ == "__main__":
    main()
