# 会话交接

最后更新：2026-12-21

## 当前目标

答题记录留痕与自主清除、800 题已练数修复、答题卡历史对错标记均已上线；800 题判断题改为对错选择自动判分也已上线（commit `3ba0ff1`，CI run `51058149369` success，线上真机验证「A 正确 / B 错误」自动判分）。当前无待推内容。

## 阻塞点

无。注意工作区里 `AGENTS.md`、`eslint.config.js`、`init.ps1`、`init.sh` 是更早会话留下的未提交改动，本会话未动，提交时不要带上。

本机与远端已通过「留备份分支 + 对齐 ref」消掉历史遗留的「同树不同哈希」，当前 HEAD 与远端同为 `74fe59b`。本机 git 协议仍推不动（代理 502 / 直连 443 超时），后续推送继续用 `python build/api_push.py`。

## 改动文件

- 修改：`src/store/useAppStore.ts`（answerLog / logAnswer / clearAnswerRecords / migrateIds / resetAll / partialize）、`src/features/quiz/QuizPage.tsx`（留痕条 + 记录写库 + 答题卡 lastResult）、`src/components/common/AnswerSheet.tsx`（上次答对/答错浅色标记与图例）、`src/features/profile/ProfilePage.tsx`（清除按钮 + AlertDialog + 导入导出）、`src/features/sichuan/SichuanPage.tsx`（800 题按 sectionId 统计已练）、`src/data/loader.ts`（无选项判断题归一为 A 正确 / B 错误）、`scripts/verify.mjs`（四条新用例 + 修配图用例覆盖 localStorage 的老问题）、`feature_list.json`、`progress.md`
- 生成：`build/verify/28-answer-history.png`、`29-clear-records.png`、`07-profile.png`、`30-sichuan-progress.png`、`30b-sichuan-progress-list.png`、`30c-answer-sheet-history.png`、`31-judge-tf.png`

## 下一步

1. 用户若反馈其他题型（如 800 题填空）仍走自评，先看数据里 `options/answer/answerText` 形态，再决定是否在 `loader.ts` 归一。
2. 用户若反馈「已练」口径不对（现按题数，不按作答次数），改 `SichuanPage` 的 `doneOf` 统计。
3. 下一次推送若 git 协议仍失败，直接 `python build/api_push.py`，推完取 `gh run list --limit 1 --json headSha,conclusion` 回执。

## 复现命令

- `npm run check` → 退出码 0，35 步全 OK，无控制台错误。
- 先红证据：实现前两条新用例分别 FAIL（`[data-last-answer]` 找不到、笔记/收藏未就绪）。
