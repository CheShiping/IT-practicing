# 会话交接

最后更新：2026-12-12 19:40

## 当前目标

四川 800 题大专题已完成入库与前端接入：1062 题 / 14 章 / 161 张插图，题库页新增第三个分段「800题」，本地门禁全绿，等待推送上线。

## 阻塞点

无。注意工作区里 `AGENTS.md`、`eslint.config.js`、`init.ps1`、`init.sh` 是更早会话留下的未提交改动，本会话未动。

## 改动文件

- 新增：`scripts/extract_sichuan.py`、`src/features/sichuan/SichuanPage.tsx`、`public/data/chapters/sc1..sc14.json`、`public/data/sichuan/{units,report}.json`、`public/figures/sc-*.webp`（161 张）
- 修改：`src/App.tsx`、`src/data/{loader,hooks}.ts`、`src/features/topics/Segments.tsx`、`scripts/{verify.mjs,prerender.mjs}`、`feature_list.json`、`progress.md`
- 生成：`build/verify/26-sichuan-chapters.png`、`27-sichuan-quiz.png`

## 下一步

1. 抽查几道带图题（如 sc3-p1-002、sc14-p1-008）与无答案题（sc14-p3-072..088）是否对得上原书。
2. 提交（`feat: 四川800题大专题入库，14章1062题含插图`），推送后取 `gh run list --limit 1 --json headSha,conclusion` 回执。
3. 线上校验 `/data/sichuan/{units,report}.json`、`/data/chapters/sc3.json`、一张 `figures/sc-*.webp` 返回 200。

## 复现命令

- `python scripts/extract_sichuan.py --dry-run` → 1062 题、22 道无答案、148 道带图
- `npm run check` → 退出码 0，33 步全 OK，无控制台错误
