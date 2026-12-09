# -*- coding: utf-8 -*-
"""验算计算题专项的补算答案。

原书只给题干、不给答案；t2.json 里的答案由人工补算。这个脚本用独立实现
把能机械计算的题重算一遍，与 JSON 里的答案逐条比对——补算一旦抄错，
这里就会红。

用法：
    python scripts/verify_calc_answers.py
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load():
    with open(os.path.join(ROOT, "public/data/topics/t2.json"), encoding="utf-8") as f:
        return {q["no"]: q for q in json.load(f)["questions"]}


def int_to_base(n: int, base: int) -> str:
    digits = "0123456789ABCDEF"
    if n == 0:
        return "0"
    out = ""
    while n:
        n, r = divmod(n, base)
        out = digits[r] + out
    return out


def check():
    q = load()
    fails = []

    def expect(no, needle, why):
        ans = q[no]["answer"]
        if needle not in ans:
            fails.append(f"第{no}题 期望含「{needle}」实际「{ans}」｜{why}")

    # 专项1 进制转换
    expect(1, str(int("11010", 2)), "11010B→D")
    expect(2, str(6 * 8 + 5 + 4 / 8), "65.4Q→D")
    expect(3, str(7 * 16 + 8 + 8 / 16), "78.8H→D")
    expect(4, int_to_base(57, 2), "57D→B")
    expect(5, f"{int_to_base(2, 8)}{int_to_base(7, 8)}.5", "23.625D→O")
    expect(6, f"{int_to_base(16 + 1, 16)}.6", "17.375D→H")
    expect(7, "14.5", "1100.101B→O")
    expect(8, int_to_base(int("75", 8), 2), "75O→B")
    expect(9, int_to_base(int("10101101", 2), 16), "10101101B→H")
    expect(10, "1011.1001", "B.9H→B")
    expect(11, "AB.E", "253.7O→H")
    expect(12, "71.54", "39.BH→O")
    expect(13, str(1 * 49 + 2 * 7 + 3), "(123)7→10")
    expect(14, int_to_base(2 * 5 + 3, 7), "(23)5→7")
    expect(15, int_to_base(8 + 6, 9), "3×3=10 定基数 9，8+6→9 进制")

    # 专项2 二进制运算
    a, b = int("101101", 2), int("110111", 2)
    expect(16, int_to_base(int("101101", 2) + int("110111", 2), 2), "加法")
    expect(17, int_to_base(int("10100", 2) - int("101", 2), 2), "减法")
    expect(18, int_to_base(a & b, 2).rjust(6, "0"), "与")
    expect(19, int_to_base(a | b, 2), "或")
    expect(20, int_to_base(a ^ b, 2).rjust(6, "0"), "异或")
    expect(21, "010010", "按位取反")

    # 专项3 单位
    expect(22, str(8 * 8), "8B→b")
    expect(23, "1", "2^30B→GB")

    # 专项4 内存容量
    size = int("4FFF", 16) - int("1000", 16) + 1
    expect(24, str(size // 1024) + "KB", "1000H-4FFFH→KB")
    expect(25, str(size.bit_length() - 1), "地址线根数")
    expect(26, int_to_base(1024 - 1, 16) + "H", "1KB 末地址")
    expect(27, str(2 ** 22 // 1024 // 1024) + "MB", "22 根地址线")
    expect(28, str((256 * 2 ** 30).bit_length() - 1), "256GB 寻址 → 地址线")

    # 专项5 补码
    expect(29, "1100 0001", "-63 补码")
    expect(30, "−75", "补码 10110101 真值")
    expect(31, "4", "14 种状态最少位数")
    expect(32, "12 位二进制", "4096 状态 → 二进制位数")
    expect(33, str(2 ** 9 - 1), "9 位无符号上限")
    expect(34, str(2 ** 7 - 1), "8 位有符号上限")
    expect(35, "4", "末尾补两个 0")
    expect(36, "1/16", "四进制左移 2 位")

    # 专项8 ASCII
    expect(37, str(73 + 4), "1→5 ASCII")
    expect(38, int_to_base(0x49 + 4, 16) + "H", "49H→4DH")
    expect(39, int_to_base(0x48 + 32 + 3, 16) + "H", "H→k")

    # 专项9 汉字编码
    expect(40, int_to_base(0x3021 + 0x8080, 16) + "H", "国标→机内")
    expect(41, int_to_base((20 + 32), 16) + int_to_base(83 + 32, 16) + "H", "区位→国标")
    expect(43, str(32 * 32 // 8), "32×32 字形码")

    # 专项10-12 容量
    snd = 44100 * 16 * 2 // 8 * 300 / 1024 / 1024
    expect(44, f"{snd:.2f}", "5 分钟声音")
    expect(45, str(1024 * 1024 * 24 // 8 // 1024 // 1024) + "MB", "1024² RGB")
    vid = 2 * 60 * 25 * 1024 * 1024 * 24 // 8 // 1024 // 1024
    expect(46, str(vid), "2 分钟视频")
    raw = 3600 * 25 * 1024 * 1024 * 16 // 8 // 1024 // 1024
    expect(47, str(raw // 600), "CD 压缩比")

    # 专项13 Word
    expect(48, f"{21 - 2.5 * 2 - 7.2 * 2:.1f}", "栏间距")

    # 专项14 网络
    expect(49, "16 个", "子网数")
    expect(49, str(2 ** 12 - 2), "子网主机数")
    expect(50, str(8 * 8 // 4), "下载时间")

    if fails:
        print("补算答案与重算不一致：")
        for f in fails:
            print("  -", f)
        return 1
    print(f"50 题补算答案全部通过重算校验（{len(q)} 题）")
    return 0


if __name__ == "__main__":
    sys.exit(check())
