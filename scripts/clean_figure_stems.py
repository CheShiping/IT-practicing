# -*- coding: utf-8 -*-
"""把「图内文字被 OCR 成噪声」的题干收敛成：引言 + 设问。

这些题的正文已经在配图里（public/figures），题干预留噪声只会把人挡在图前面。
只动这 12 道，逐条给出裁剪依据。

用法：python scripts/clean_figure_stems.py [--dry-run]
"""
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CH = os.path.join(ROOT, "public/data/chapters")

SUB = re.compile(r"[（(]1[）)]")


INTRO = re.compile(r"回答下\s*列\s*问题[。：]|请回答以下\s*问题[：。]")


def keep_intro_and_questions(s):
    """保留到引言结束，再从（1）接上设问。"""
    m = INTRO.search(s)
    if not m:
        return None
    end = m.end()
    q = SUB.search(s, end)
    if not q:
        return None
    return s[:end].rstrip() + " " + s[q.start():]


def cut_tail(s, anchor):
    i = s.rfind(anchor)
    return s[:i + len(anchor)].rstrip() if i >= 0 else None


def first_sentence(s):
    i = s.find("。")
    return s[:i + 1] if i >= 0 else None


RULES = {
    "ch1-comprehensive-1": keep_intro_and_questions,
    "ch3-w-comprehensive-11": keep_intro_and_questions,
    "ch3-w-comprehensive-12": keep_intro_and_questions,
    "ch3-w-comprehensive-13": keep_intro_and_questions,
    "ch3-e-comprehensive-14": keep_intro_and_questions,
    "ch3-e-comprehensive-15": keep_intro_and_questions,
    "ch3-p-comprehensive-10": keep_intro_and_questions,
    "ch3-p-comprehensive-12": keep_intro_and_questions,
    "ch3-w-single-27": first_sentence,
    "ch3-e-analysis-6": first_sentence,
    "ch3-w-blank-9": lambda s: cut_tail(s, "所示的效果。"),
    "ch2-judge-53": lambda s: cut_tail(s, "()"),
}


def main():
    dry = "--dry-run" in sys.argv
    for f in sorted(os.listdir(CH)):
        path = os.path.join(CH, f)
        data = json.load(open(path, encoding="utf-8"))
        changed = False
        for q in data["questions"]:
            fn = RULES.get(q["id"])
            if not fn:
                continue
            new = fn(q["stem"])
            if not new or new == q["stem"]:
                print(f"--  {q['id']} 未裁剪")
                continue
            print(f"■ {q['id']}  {len(q['stem'])} -> {len(new)} 字")
            print(f"   前: {q['stem'][:60]}…")
            print(f"   后: {new[:60]}…")
            new = new.replace("。。", "。").replace("缩世", "缩进")
            new = re.sub(r"[。\.]{2,}$", "。", new)
            new = re.sub(r"\s*[⑩@]?\s*[一二三四五六七八九十]、[^\s]{0,8}题\s*$", "", new)
            new = re.sub(r"[\s自⑩@]+$", "", new)
            q["stem"] = new
            changed = True
        if changed and not dry:
            with open(path, "w", encoding="utf-8", newline="") as fh:
                json.dump(data, fh, ensure_ascii=False, separators=(",", ":"))
    if dry:
        print("（dry-run，未落盘）")


if __name__ == "__main__":
    main()
