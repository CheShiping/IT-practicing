# 会话交接

最后更新：2026-12-21

## 当前目标

答题记录留痕与自主清除已完成并上线：重做同组题显示上次作答且仍可重做，「我的」页新增「清除答题记录」按钮，只清作答明细/正确率/错题本，保留笔记、收藏、背诵自评。本地门禁全绿（35 步），CI success，线上 bundle 已校验。

## 阻塞点

无。注意工作区里 `AGENTS.md`、`eslint.config.js`、`init.ps1`、`init.sh` 是更早会话留下的未提交改动，本会话未动，提交时不要带上。

本机与远端已通过「留备份分支 + 对齐 ref」消掉历史遗留的「同树不同哈希」，当前 HEAD 与远端同为 `74fe59b`。本机 git 协议仍推不动（代理 502 / 直连 443 超时），后续推送继续用 `python build/api_push.py`。

## 改动文件

- 修改：`src/store/useAppStore.ts`（answerLog / logAnswer / clearAnswerRecords / migrateIds / resetAll / partialize）、`src/features/quiz/QuizPage.tsx`（留痕条 + 记录写库 + 答题卡标记）、`src/components/common/AnswerSheet.tsx`（practiced 标记与图例）、`src/features/profile/ProfilePage.tsx`（清除按钮 + AlertDialog + 导入导出）、`scripts/verify.mjs`（两条新用例 + 修配图用例覆盖 localStorage 的老问题）、`feature_list.json`、`progress.md`
- 生成：`build/verify/28-answer-history.png`、`29-clear-records.png`、`07-profile.png`

## 下一步

1. 本次已全部完成：提交 `74fe59b`、CI run `50796637291` success、线上 bundle 含新文案。文档回执已补齐，待提交后工作区干净。
2. 用户若反馈留痕条文案/位置不合适，按 `data-last-answer` 定位调整；若反馈清除范围不对，改 `clearAnswerRecords`。
3. 下一次推送若 git 协议仍失败，直接 `python build/api_push.py`，推完取 `gh run list --limit 1 --json headSha,conclusion` 回执。

## 复现命令

- `npm run check` → 退出码 0，35 步全 OK，无控制台错误。
- 先红证据：实现前两条新用例分别 FAIL（`[data-last-answer]` 找不到、笔记/收藏未就绪）。
