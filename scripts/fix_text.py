# -*- coding: utf-8 -*-
"""题库文本修复：清理 PDF 文字层带来的字符级异常。

设计原则
--------
1. 只改字符，不改题号、字段结构、选项数量、答案顺序。
2. 每条规则都有明确依据，不做猜测性改写。
3. 无法确证的整段噪声不修，进 build/text-fix-report.json 的 unhandled 清单。
4. 幂等：重复运行不产生新改动。

用法
----
    python scripts/fix_text.py            # 就地修复，并写报告
    python scripts/fix_text.py --dry-run  # 只统计与出报告，不落盘
"""
import json
import os
import re
import sys
import collections

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CH_DIR = os.path.join(ROOT, "public/data/chapters")
REPORT = os.path.join(ROOT, "build/text-fix-report.json")

CJK = r"\u4e00-\u9fff"

# ---------------------------------------------------------------------------
# 一、词形修正：OCR 把形近字写错，且错误形式在本语料中只可能是笔误
# ---------------------------------------------------------------------------
PHRASES = [
    # “单”被认成“羊”：单击 / 单元格 / 菜单 / 单任务 …
    ("羊元格", "单元格"),
    ("羊元", "单元"),
    ("羊击", "单击"),
    ("菜羊", "菜单"),
    ("羊任务", "单任务"),
    ("羊用户", "单用户"),
    ("羊选", "单选"),
    ("羊位", "单位"),
    ("羊个", "单个"),
    ("羊栏", "单栏"),
    ("羊词", "单词"),
    ("羊独", "单独"),
    ("羊一", "单一"),
    ("简羊", "简单"),
    ("羊去", "单击"),
    ("单去", "单击"),
    # 文档
    ("文挡", "文档"),
    ("文裆", "文档"),
    # 页眉
    ("页屑", "页眉"),
    ("页肩", "页眉"),
    # 按钮 / 工具栏 / 芯片组（纽在本语料中只作“组”讲）
    ("安钮", "按钮"),
    ("芯片纽", "芯片组"),
    ("工具纽", "工具栏"),
    ("一纽", "一组"),
    ("按纽", "按钮"),
    ("纽", "组"),
    # 账户
    ("怅户", "账户"),
    # 成本 / 密集
    ("戚本", "成本"),
    ("集戚", "密集"),
    # 崩溃 / 优秀 / 精析
    ("崩渍", "崩溃"),
    ("优雯", "优秀"),
    ("精靳", "精析"),
    # 硒鼓
    ("踊鼓", "硒鼓"),
    # 运行 / 滚动条
    ("垣行", "运行"),
    ("液动条", "滚动条"),
    # 插槽
    ("插庄", "插槽"),
    # 扩展名 .ppt
    ("p吨", "ppt"),
    # 所示 / 混合 / 微型 / 灰度
    ("听示", "所示"),
    ("提合", "混合"),
    ("做型", "微型"),
    ("灰皮", "灰度"),
    # 混排 / 混合引用
    ("？昆排", "混排"),
    ("？昆合", "混合"),
    ("1昆合", "混合"),
    ("昆合", "混合"),
    # 网络名词
    ("CCCITT", "CCITT"),
    # 光盘标准写法
    ("CD ROM", "CD-ROM"),
    ("CD RW", "CD-RW"),
    ("CD R", "CD-R"),
    # 蜂窝
    ("蜂常", "蜂窝"),
    ("SG技术", "5G技术"),
    ("简称SG", "简称5G"),
    # 属性
    ("属’性", "属性"),
    # 页眉噪声里的“信息技术”
    ("信息援术", "信息技术"),
    ("宦息报术", "信息技术"),
    # 题型标题残留
    ("简苍题", "简答题"),
    ("简窑题", "简答题"),
    ("单项在挥题", "单项选择题"),
    ("平。断题", "判断题"),
    ("睁六、综合应用题", "六、综合应用题"),
    ("ft五、简答题", "五、简答题"),
    ("镇六、综合应用题", "六、综合应用题"),
    # 域名与十六进制：O/l 被认成 0/1，pkt 为 pku 的误识
    ("bbs . pkt』.???. e n", "bbs.pku.???.cn"),
    ("为e n。", "为cn。"),
    ("BOAl Bl A 4", "B0A1B1A4"),
    ("BOAl Bl A4", "B0A1B1A4"),
    # “使”被认成“1吏”
    ("1吏用", "使用"),
    # 数据清单
    ("清羊", "清单"),
    # 断成两截的专有名词
    ("J ava", "Java"),
    ("Int e l", "Intel"),
    ("VLS I", "VLSI"),
]

# 页眉页脚残片：整段删除（不是题目内容）
DROP_FRAGMENTS = [
    "刷题－i十暨杭基础如泪",
    "局 宦息报术·题库",
    "信息援术·题库",
]

# ---------------------------------------------------------------------------
# 二、正则规则
# ---------------------------------------------------------------------------
RE_HEX_E = re.compile(r"£(?=[0-9A-Fa-f])")
RE_DIGIT_SPACE = re.compile(r"(?<=\d) +(?=\d)")
RE_CJK_SPACE = re.compile(rf"(?<=[{CJK}]) +(?=[{CJK}])")
RE_ASCII_RUN = re.compile(r"[A-Za-z]{1,12}(?: [A-Za-z]{1,12}){1,4}")
RE_CTRL = re.compile(r"C\s?t\s?r\s?[l1!！]")
RE_SHEET = re.compile(r"Sh\s?e\s?e\s?t\s?([l1I])\b")
RE_ARPANET = re.compile(r"(?<![A-Za-z])RPANET\b")
# Windows 文件名非法字符表里的 * 被认成 关 / 兴 / 1
RE_STAR_A = re.compile(r"：、 ?关、？")
RE_STAR_B = re.compile(r"：1、？")
RE_STAR_C = re.compile(r"？和兴")
RE_AD = re.compile(r"\s*@?\s*江西省普通高校专")
# 二进制语境里被印成句号的“0”
RE_QUOTE_ZERO = re.compile(r"“[ ]?。[ ]?”")
BINARY_WORDS = ("二进制", "比特", "主机位", "网络位", "子网掩码")


def _all_texts(q):
    yield q.get("stem", "")
    for o in q.get("options", []):
        yield o.get("text", "")
    yield q.get("analysis", "")


def load_known_tokens(questions):
    """从语料自身抽取英文词作合并判据：只认出现两次以上的干净写法。"""
    known = collections.Counter()
    for q in questions:
        for s in _all_texts(q):
            for m in re.finditer(r"[A-Za-z][A-Za-z0-9]{2,}", s):
                known[m.group()] += 1
    return {w for w, n in known.items() if n >= 2}


def merge_ascii(s, known_lower):
    """把被空格劈开的英文单词合回去；只在合并结果与语料中的干净写法完全一致时动作。"""
    n = 0

    def repl(m):
        nonlocal n
        raw = m.group()
        cand = raw.replace(" ", "")
        if cand.lower() in known_lower:
            n += 1
            return cand
        return raw

    return RE_ASCII_RUN.sub(repl, s), n


def _fix_once(s, kind, known_lower, is_analysis, allow_zero):
    counts = collections.Counter()
    samples = []

    def note(rule, before, after, n=1):
        counts[rule] += n
        if len(samples) < 8:
            samples.append({"rule": rule, "before": before, "after": after})

    # 1. 词形修正
    for bad, good in PHRASES:
        c = s.count(bad)
        if c:
            note("字形混淆", bad, good, c)
            s = s.replace(bad, good)

    # 2. 页眉页脚残片
    for frag in DROP_FRAGMENTS:
        if frag in s:
            note("页眉残片", frag, "", 1)
            s = s.replace(frag, "")

    # 3. 十六进制与单元格地址中 £ 实为 E
    hits = RE_HEX_E.findall(s)
    if hits:
        note("£→E", "3£5.7 / £2", "3E5.7 / E2", len(hits))
        s = RE_HEX_E.sub("E", s)

    # 4. Ctrl 系列（l 被认成 ! 或 1）
    hits = [m for m in RE_CTRL.finditer(s) if m.group() != "Ctrl"]
    if hits:
        note("Ctrl 归一", "Ct r!", "Ctrl", len(hits))
        s = RE_CTRL.sub("Ctrl", s)

    # 5. Sheet1 中把 1 认成 l 或 I
    hits = [m for m in RE_SHEET.finditer(s) if m.group() != "Sheet1"]
    if hits:
        note("Sheet1 归一", "Sheet l", "Sheet1", len(hits))
        s = RE_SHEET.sub("Sheet1", s)

    # 5b. ARPANET（防止二次替换成 AARPANET）
    n = len(RE_ARPANET.findall(s))
    if n:
        note("ARPANET", "RPANET", "ARPANET", n)
        s = RE_ARPANET.sub("ARPANET", s)

    # 6. 英文断词合并
    s, n = merge_ascii(s, known_lower)
    if n:
        note("英文断词", "Exce l", "Excel", n)

    # 5c. 二进制语境：“。”实为“0”
    if allow_zero:
        n = len(RE_QUOTE_ZERO.findall(s))
        if n:
            note("句号→0", "“。”", "“0”", n)
            s = RE_QUOTE_ZERO.sub("“0”", s)

    # 6b. 文件名非法字符表里的 *
    for rx in (RE_STAR_A, RE_STAR_B, RE_STAR_C):
        if rx.search(s):
            note("非法字符*", rx.search(s).group(), "*", 1)
            s = rx.sub("：、*、？" if rx is RE_STAR_A else ("：*、？" if rx is RE_STAR_B else "？和*"), s)

    # 6c. 卷尾封面广告（ISBN、QQ 群、定价），不属于题目内容
    m = RE_AD.search(s)
    if m:
        note("封面广告截断", s[m.start():m.start() + 20] + "…", "", 1)
        s = s[:m.start()].rstrip()

    # 7. 数字被空格劈开
    n = len(RE_DIGIT_SPACE.findall(s))
    if n:
        note("数字断行", "1011 0000", "10110000", n)
        s = RE_DIGIT_SPACE.sub("", s)

    # 8. 汉字之间的多余空格：解析与选择题/判断题题干可清；填空、简答题干保留空位
    if is_analysis or kind in ("single", "multi", "judge"):
        n = 0
        while True:
            new = RE_CJK_SPACE.sub("", s)
            if new == s:
                break
            n += len(RE_CJK_SPACE.findall(s))
            s = new
        if n:
            note("汉字间空格", "大战 中", "大战中", n)

    return s, counts, samples


def fix_field(s, kind, known_lower, is_analysis, allow_zero=False):
    """反复应用直到不再变化，保证空格清理后暴露出的错字也能被同一轮修掉。"""
    total = collections.Counter()
    samples = []
    for _ in range(4):
        s, c, smp = _fix_once(s, kind, known_lower, is_analysis, allow_zero)
        total.update(c)
        for item in smp:
            if len(samples) < 8 and item not in samples:
                samples.append(item)
        if not c:
            break
    return s, total, samples


def main():
    dry = "--dry-run" in sys.argv
    files = [os.path.join(CH_DIR, f) for f in sorted(os.listdir(CH_DIR))]
    data, all_q = {}, []
    for fp in files:
        d = json.load(open(fp, encoding="utf-8"))
        data[fp] = d
        all_q.extend(d["questions"])

    known = load_known_tokens(all_q)
    known_lower = {w.lower() for w in known}

    totals = collections.Counter()
    changes = []
    per_file = collections.Counter()
    changed_fields = scanned = 0

    for fp, d in data.items():
        for q in d["questions"]:
            joined = "".join(_all_texts(q))
            allow_zero = any(w in joined for w in BINARY_WORDS)
            targets = [("stem", q.get("stem", ""), False),
                       ("analysis", q.get("analysis", ""), True)]
            for i, o in enumerate(q.get("options", [])):
                targets.append((f"options[{i}].text", o.get("text", ""), False))
            for field, text, is_analysis in targets:
                if not text:
                    continue
                scanned += 1
                new, counts, samples = fix_field(text, q["kind"], known_lower, is_analysis, allow_zero)
                if new == text:
                    continue
                changed_fields += 1
                totals.update(counts)
                per_file[os.path.basename(fp)] += sum(counts.values())
                changes.append({
                    "file": os.path.basename(fp),
                    "id": q["id"],
                    "field": field,
                    "rules": dict(counts),
                    "samples": samples,
                })
                if field == "stem":
                    q["stem"] = new
                elif field == "analysis":
                    q["analysis"] = new
                else:
                    idx = int(field[8:].split("]")[0])
                    q["options"][idx]["text"] = new

    unhandled = [
        {"id": "ch3-w-comprehensive-11", "field": "stem",
         "reason": "图3-37 的 Word 文档正文（老舍《猫》）被 OCR 成整段噪声，需照原书 P113 重录，单字替换无法还原"},
        {"id": "ch3-w-comprehensive-12", "field": "stem",
         "reason": "图3-38《孔乙己》段落整段噪声，连续多字错乱，逐字猜测等于改写原文"},
        {"id": "ch3-w-comprehensive-13", "field": "stem",
         "reason": "图3-40 朱自清《春》段落整段噪声，含大量伪字，无法确定原文用字"},
        {"id": "ch3-w-blank-9", "field": "stem",
         "reason": "题图3-27 之后 300 余字为扫描噪声，语义不可恢复"},
        {"id": "ch3-w-single-27", "field": "stem",
         "reason": "题干混入 3.1 节正文 OCR 噪声，需对照原书 P60 重录"},
        {"id": "ch3-p-comprehensive-10", "field": "stem",
         "reason": "图3-44 幻灯片内文字被破坏，仅部分可辨"},
        {"id": "ch3-p-comprehensive-12", "field": "stem",
         "reason": "图3-46 界面截图文字噪声（网址、按钮名），无法确证"},
        {"id": "ch3-e-analysis-6", "field": "stem",
         "reason": "图3-28 目录与小图注混排，字符错乱且版面关系丢失"},
        {"id": "ch3-e-comprehensive-14", "field": "stem",
         "reason": "图3-41 表格数据被压成一行，行列关系与姓名均不可靠"},
        {"id": "ch3-e-comprehensive-15", "field": "stem",
         "reason": "图3-42 表格数据同理，姓名与分数已粘连"},
        {"id": "ch1-comprehensive-1", "field": "stem",
         "reason": "图15 结构图图注噪声（控制流/数据流标注），图内文字无法逐字还原"},
        {"id": "ch2-judge-53", "field": "analysis",
         "reason": "解析末尾粘连答案区乱码行（“飞泣。、瑞空器”），属整块串行，无法判定原貌"},
    ]

    touched = {(c["id"], c["field"]) for c in changes}
    qmap = {q["id"]: q for q in all_q}
    for item in unhandled:
        q = qmap[item["id"]]
        item["partiallyFixed"] = (item["id"], item["field"]) in touched
        item["sample"] = q[item["field"]][:80]

    report = {
        "scannedFiles": [os.path.basename(f) for f in files],
        "scannedQuestions": len(all_q),
        "scannedTextFields": scanned,
        "changedFields": changed_fields,
        "changedTotal": sum(totals.values()),
        "byRule": dict(totals.most_common()),
        "byFile": dict(sorted(per_file.items())),
        "changes": changes,
        "unhandled": unhandled,
    }

    if not dry:
        for fp, d in data.items():
            with open(fp, "w", encoding="utf-8", newline="") as fh:
                json.dump(d, fh, ensure_ascii=False, separators=(",", ":"))
        with open(REPORT, "w", encoding="utf-8") as fh:
            json.dump(report, fh, ensure_ascii=False, indent=2)

    print(f"扫描 {len(files)} 个文件 / {len(all_q)} 题 / {scanned} 个文本字段")
    print(f"改动字段 {changed_fields} 个，改动点 {sum(totals.values())} 处")
    for k, v in totals.most_common():
        print(f"  {k}: {v}")
    print(f"未处理 {len(unhandled)} 项")
    if dry:
        print("（dry-run，未落盘）")


if __name__ == "__main__":
    main()
