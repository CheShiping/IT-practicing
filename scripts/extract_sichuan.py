# -*- coding: utf-8 -*-
"""把《四川800题-答案+解析》解析成在线题库。

原书虽叫 800 题，实际收录 947 客观 + 25 简答 + 88 应用 = 1060 题，
按 14 章编排，题号在每章/每部分内从 001 严格连续递增。本脚本：

1. 逐页取 block，过滤每页固定的 3 张水印图（侧栏 + 二维码）；
2. 靠「期望题号」切题（解析正文里三位数字很多，只认连续的那个），
   状态机收集题干 / 选项 / 答案 / 解析；
3. 按 y 坐标把插图归到所属题目，裁成 WebP；
4. 输出 public/data/chapters/sc{1..14}.json（复用现有 Chapter 结构，
   答题页可直接按 chapterIds 加载）与 public/data/sichuan/units.json。

用法：
    python scripts/extract_sichuan.py --dry-run   # 只统计，不写文件
    python scripts/extract_sichuan.py             # 生成数据与插图
"""
import argparse
import json
import os
import re
from collections import Counter

import pymupdf
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PDF = os.path.join(ROOT, "docx/题库/四川-800题-答案+解析.pdf")
CH_DIR = os.path.join(ROOT, "public/data/chapters")
SC_DIR = os.path.join(ROOT, "public/data/sichuan")
FIG_DIR = os.path.join(ROOT, "public/figures")
BOOK = "四川800题·答案+解析"

BODY_START = 7          # 正文从 PDF 第 7 页（原书第 1 页）开始
WATERMARK_XREF = {1, 2, 3, 436, 437, 438}
DPI, MAX_W = 200, 1400
SCALE = DPI / 72

CH_TITLE = re.compile(r"^第\s*(\d+)\s*章\s+(.+)$")
PART_TITLE = re.compile(r"^第([一二三])部分")
QNO = re.compile(r"^(\d{3})\s*(.*)$")
OPT = re.compile(r"([A-F])\s*[、.．]\s*")
OPT_LINE = re.compile(r"^([A-F])\s*[、.．]\s*(.*)$")
ANS = re.compile(r"^(答案|答)\s*[：:]\s*(.*)$")
ANA = re.compile(r"^(解析)\s*[：:]\s*(.*)$")
POINT = re.compile(r"^重点\s*[：:]")
KNOW = re.compile(r"^\d{2}\s")

CHAPTERS = [
    (1, "计算机概述"), (2, "信息表示与编码"), (3, "计算机系统组成"), (4, "操作系统"),
    (5, "计算机网络"), (6, "网页设计"), (7, "信息安全"), (8, "多媒体技术"),
    (9, "计算机新技术"), (10, "字处理软件"), (11, "演示文稿软件"), (12, "电子表格软件"),
    (13, "数据库技术"), (14, "程序设计"),
]
CHAPTER_TITLE = {n: t for n, t in CHAPTERS}

# 知识点编号 -> 章：目录页里 01..98 的知识点按章连续编排
KNOW_RANGES = [(10, 1), (17, 2), (28, 3), (37, 4), (48, 5), (51, 6), (55, 7),
               (60, 8), (70, 9), (75, 10), (79, 11), (84, 12), (88, 13), (98, 14)]


def chapter_of_know(no):
    for top, ch in KNOW_RANGES:
        if no <= top:
            return ch
    return 14


def page_lines(page):
    out = []
    for b in page.get_text("dict")["blocks"]:
        if b["type"] != 0:
            continue
        t = "".join(s["text"] for l in b["lines"] for s in l["spans"]).strip()
        if not t or re.match(r"^第?\s*\d+\s*页$", t):
            continue
        out.append((b["bbox"][1], b["bbox"][3], t))
    out.sort(key=lambda x: x[0])
    return out


def page_images(page):
    """真实插图 [(y0, y1, xref)]；get_image_info 的 xref 才能拿原图。"""
    out = []
    for info in page.get_image_info(xrefs=True):
        xref = info.get("xref")
        x0, y0, x1, y1 = info["bbox"]
        if not xref or x0 > 480:      # 右侧竖条水印与二维码
            continue
        if (x1 - x0) < 20 or (y1 - y0) < 20:
            continue
        out.append((y0, y1, xref))
    return out


def kind_of(stem, options, answer, part):
    if part == 2:
        return "short"
    if part == 3:
        return "comprehensive"
    if options:
        letters = re.findall(r"[A-F]", answer)
        return "multi" if len(letters) > 1 else "single"
    if re.search(r"(对|错|正确|错误|√|×)$", answer) or "（   ）" in stem or "(   )" in stem:
        return "judge"
    return "blank"


def parse(doc):
    chapters = {n: {"id": f"sc{n}", "title": t, "order": n, "questions": []}
                for n, t in CHAPTERS}
    part = 0
    ch = 0
    know = 0
    expected = 0
    cur = None
    buf = []
    stage = "stem"
    stats = Counter()

    def flush():
        nonlocal cur, buf, stage
        if not cur:
            return
        stem = "".join(x[1] for x in buf if x[0] == "stem").strip()
        ana = "\n".join(x[1] for x in buf if x[0] == "analysis").strip()
        ans = "\n".join(x[1] for x in buf if x[0] == "answer").strip() or cur["answer0"].strip()
        kind = kind_of(stem, cur["options"], ans, cur["part"])
        cur.update(stem=stem, kind=kind, answer=ans, analysis=ana, stage=stage)
        if kind in ("single", "multi"):
            cur["answer"] = sorted(set(re.findall(r"[A-F]", ans)))
        elif kind == "judge":
            v = "对" if ans.startswith(("对", "正确", "√")) else "错"
            cur["answer"], cur["answerText"] = [v], v
        else:
            cur["answer"] = []
            cur["answerText"] = ans
        if not cur["stem"]:
            cur["stem"] = f"（原书此处为图，题号 {cur['no']:03d}）"
        cur.pop("answer0", None)
        cur.pop("stage", None)
        chapters[cur_ch_of(cur)]["questions"].append(cur)
        stats[f"ch{cur_ch_of(cur)}-{kind}"] += 1
        stats[f"part{cur['part']}"] += 1
        cur, buf, stage = None, [], "stem"

    def cur_ch_of(q):
        return q["chapterIdNum"]

    for pi in range(BODY_START, len(doc)):
        page = doc[pi]
        lines, imgs = page_lines(page), page_images(page)
        for y0, y1, text in lines:
            s = text.strip()
            m = CH_TITLE.match(s)
            if m:
                flush()
                ch, know, expected = int(m.group(1)), 0, 1
                continue
            m = PART_TITLE.match(s)
            if m:
                flush()
                part, expected = {"一": 1, "二": 2, "三": 3}[m.group(1)], 1
                continue
            if POINT.match(s):
                continue
            m = KNOW.match(s)
            if m and len(s) < 40 and expected > 1:
                num = int(s[:2].strip())
                if 1 <= num <= 98:
                    flush()
                    know = num
                    # 简答/应用部分按知识点归章；客观题章由「第N章」标题定，不猜
                    if part != 1:
                        ch = chapter_of_know(num)
                    continue
            m = QNO.match(s)
            if m and int(m.group(1)) == expected:
                flush()
                expected += 1
                if not part:
                    part = 1
                assigned_ch = ch if part == 1 else (chapter_of_know(know) if know else 14)
                cur = {
                    "id": f"sc{assigned_ch}-p{part}-{m.group(1)}",
                    "chapterIdNum": assigned_ch,
                    "no": int(m.group(1)),
                    "bookNo": int(m.group(1)),
                    "part": part,
                    "know": know,
                    "page": pi + 1,
                    "bookPage": pi + 1 - 6,
                    "stem0": m.group(2),
                    "answer0": "",
                    "options": [],
                    "_figs": [],
                }
                buf = [("stem", m.group(2))]
                stage = "stem"
                for iy0, iy1, xref in imgs:
                    if y0 - 4 <= iy0 <= y1 + 200:
                        cur["_figs"].append(xref)
                continue
            if not cur:
                continue
            m = OPT_LINE.match(s)
            if m and stage == "stem":
                # 有的题四个选项挤在一个 block：「A、xx B、yy C、zz D、ww」
                parts = list(OPT.finditer(s))
                if len(parts) > 1:
                    for i, pm in enumerate(parts):
                        end = parts[i + 1].start() if i + 1 < len(parts) else len(s)
                        cur["options"].append({
                            "key": pm.group(1),
                            "text": s[pm.end():end].strip(),
                        })
                else:
                    cur["options"].append({"key": m.group(1), "text": m.group(2).strip()})
                continue
            m = ANS.match(s)
            if m:
                stage = "answer"
                if m.group(2).strip():
                    buf.append(("answer", m.group(2).strip()))
                else:
                    cur["answer0"] = ""
                continue
            m = ANA.match(s)
            if m:
                stage = "analysis"
                if m.group(2).strip():
                    buf.append(("analysis", m.group(2).strip()))
                continue
            buf.append((stage, s))
            if stage == "stem":
                for iy0, iy1, xref in imgs:
                    if y0 - 2 <= iy0 <= y1 + 4:
                        cur["_figs"].append(xref)
    flush()
    return chapters, stats


def save_figures(doc, chapters):
    """把题目挂的 xref 原图抽成 WebP，返回 {xref: figure_meta}。"""
    os.makedirs(FIG_DIR, exist_ok=True)
    cache = {}
    seen = set()
    for c in chapters.values():
        for q in c["questions"]:
            for xref in q.get("_figs", []):
                if xref in cache:
                    continue
                if xref in seen:
                    continue
                seen.add(xref)
                try:
                    info = doc.extract_image(xref)
                except Exception:
                    continue
                ext = info.get("ext", "png")
                tmp = os.path.join(FIG_DIR, f"sc-tmp.{ext}")
                with open(tmp, "wb") as f:
                    f.write(info["image"])
                im = Image.open(tmp).convert("RGB")
                os.remove(tmp)
                # 裁掉四周纯白边（图本身白底，留 4px 呼吸）
                import numpy as np
                arr = np.asarray(im)
                mask = (arr < 245).any(axis=2)
                ys, xs = np.where(mask)
                if len(xs) and len(ys):
                    pad = 4
                    im = im.crop((max(0, xs.min() - pad), max(0, ys.min() - pad),
                                  min(im.width, xs.max() + pad + 1),
                                  min(im.height, ys.max() + pad + 1)))
                w, h = im.size
                if w > MAX_W:
                    im = im.resize((MAX_W, round(h * MAX_W / w)), Image.LANCZOS)
                    w, h = im.size
                name = f"sc-{xref}.webp"
                im.save(os.path.join(FIG_DIR, name), "WEBP", quality=82, method=5)
                cache[xref] = {
                    "src": f"figures/{name}",
                    "caption": f"原书 p{q['bookPage']} 插图",
                    "page": q["bookPage"],
                    "w": w, "h": h,
                }
    return cache


def build_output(doc, chapters):
    figures = save_figures(doc, chapters)
    os.makedirs(CH_DIR, exist_ok=True)
    os.makedirs(SC_DIR, exist_ok=True)
    units = []
    report = {"source": BOOK, "generated": True, "chapters": []}
    no_answer = []
    for n, title in CHAPTERS:
        c = chapters[n]
        questions = []
        kinds = Counter()
        for q in sorted(c["questions"], key=lambda x: (x["part"], x["no"], x["page"])):
            figs = list(dict.fromkeys(q.get("_figs", [])))
            figure = figures.get(figs[0]) if figs else None
            kind = q["kind"]
            has_answer = bool(q["answer"] or q.get("answerText"))
            if not has_answer:
                no_answer.append({"id": q["id"], "page": q["bookPage"], "stem": q["stem"][:40]})
            kinds[kind] += 1
            item = {
                "id": q["id"],
                "chapterId": f"sc{n}",
                "sectionId": f"sc{n}-{kind}",
                "bookNo": q["bookNo"],
                "no": q["no"],
                "type": kind if kind in ("single", "multi", "judge") else "subjective",
                "kind": kind,
                "stem": q["stem"],
                "options": q["options"],
                "answer": q["answer"],
                "source": {"book": BOOK, "page": q["bookPage"]},
                "figure": figure,
                "part": q["part"],
                "know": q["know"],
                "flags": [] if has_answer else ["原书未给答案"],
            }
            if q.get("answerText"):
                item["answerText"] = q["answerText"]
            if q["analysis"]:
                item["analysis"] = q["analysis"]
            # 去掉 None 字段，保持 JSON 干净
            item = {k: v for k, v in item.items() if v is not None}
            questions.append(item)
        # 小节：按题型分组（每个题型一个小节，自动判分口径沿用现有规则）
        sections = []
        for kind in ("single", "multi", "judge", "blank", "short", "comprehensive"):
            qs = [x for x in questions if x["kind"] == kind]
            if not qs:
                continue
            sid = f"sc{n}-{kind}"
            gradable = kind in ("single", "multi", "judge")
            sections.append({
                "id": sid, "chapterId": f"sc{n}", "title": KIND_LABEL[kind],
                "kind": kind, "autoJudged": gradable,
                "questionCount": len(qs), "usableCount": len(qs),
            })
        chapter = {
            "id": f"sc{n}", "title": title, "order": n,
            "source": BOOK, "sections": sections, "questions": questions,
        }
        with open(os.path.join(CH_DIR, f"sc{n}.json"), "w", encoding="utf-8") as f:
            json.dump(chapter, f, ensure_ascii=False, separators=(",", ":"))
        for s in sections:
            units.append({
                "id": s["id"], "chapterId": f"sc{n}", "chapterTitle": title,
                "title": s["title"], "kind": s["kind"], "autoJudged": s["autoJudged"],
                "questionCount": s["questionCount"], "gradableCount": s["questionCount"] if s["autoJudged"] else 0,
            })
        report["chapters"].append({
            "id": f"sc{n}", "title": title, "questions": len(questions),
            "byKind": dict(kinds),
        })
    with open(os.path.join(SC_DIR, "units.json"), "w", encoding="utf-8") as f:
        json.dump({"units": units}, f, ensure_ascii=False, indent=2)
    report["total"] = sum(x["questions"] for x in report["chapters"])
    report["figures"] = len(figures)
    report["noAnswer"] = no_answer
    with open(os.path.join(SC_DIR, "report.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    return figures, report


KIND_LABEL = {
    "single": "单项选择题", "multi": "多项选择题", "judge": "判断题",
    "blank": "填空题", "short": "简答题", "comprehensive": "综合应用题",
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    args = ap.parse_args()
    doc = pymupdf.open(PDF)
    chapters, stats = parse(doc)
    print("=== 统计 ===")
    for n, t in CHAPTERS:
        qs = chapters[n]["questions"]
        kinds = Counter(q["kind"] for q in qs)
        print(f"第{n:2d}章 {t:12s} {len(qs):3d} 题  " +
              " ".join(f"{k}:{v}" for k, v in sorted(kinds.items())))
    total = sum(len(c["questions"]) for c in chapters.values())
    print("合计", total, "题")
    print("分部分", {k: v for k, v in sorted(stats.items()) if k.startswith("part")})
    bad = []
    for c in chapters.values():
        for q in c["questions"]:
            why = []
            if not q["stem"]:
                why.append("无题干")
            if not q["answer"] and not q.get("answerText"):
                why.append("无答案")
            if q["kind"] in ("single", "multi") and len(q["options"]) < 2:
                why.append("选项不足")
            if q["kind"] in ("single", "multi") and any(
                ord(x) - 65 >= len(q["options"]) for x in q["answer"]
            ):
                why.append("答案越界")
            if why:
                bad.append((q["id"], q["bookPage"], ",".join(why), q["stem"][:36]))
    print("异常题", len(bad))
    for row in bad[:40]:
        print("  ", *row)
    print("带图题", sum(1 for c in chapters.values() for q in c["questions"] if q.get("_figs")))
    if not args.dry_run:
        figures, report = build_output(doc, chapters)
        print("=== 写出 ===")
        print("插图", len(figures), "张 → public/figures/sc-*.webp")
        print("章节 JSON", len(CHAPTERS), "份 → public/data/chapters/sc*.json")
        print("units", sum(len(c["sections"]) for c in
                           (json.load(open(os.path.join(CH_DIR, f"sc{n}.json"), encoding="utf-8"))
                            for n in range(1, 15))), "个")
        print("无答案题", len(report["noAnswer"]), "道（已显式标注，不代答）")


if __name__ == "__main__":
    main()
