# 会话交接

最后更新：2026-12-21

## 当前目标

答题记录留痕与自主清除已完成：重做同组题会显示上次作答且仍可重做，「我的」页新增「清除答题记录」按钮，只清作答明细/正确率/错题本，保留笔记、收藏、背诵自评。本地门禁全绿（35 步），等待提交与上线。

## 阻塞点

无。注意工作区里 `AGENTS.md`、`eslint.config.js`、`init.ps1`、`init.sh` 是更早会话留下的未提交改动，本会话未动，提交时不要带上。

远端与本地存在历史遗留的「同内容不同哈希」：之前用 GitHub Git Data API 推过，本机 HEAD 与远端 ref 可能分叉。推送前先 `git fetch origin`，若 fast-forward 失败，按 `progress.md` 里 2026-12-11 / 12-12 的做法用 API 推，不要强行覆盖远端。

## 改动文件

- 修改：`src/store/useAppStore.ts`（answerLog / logAnswer / clearAnswerRecords / migrateIds / resetAll / partialize）、`src/features/quiz/QuizPage.tsx`（留痕条 + 记录写库 + 答题卡标记）、`src/components/common/AnswerSheet.tsx`（practiced 标记与图例）、`src/features/profile/ProfilePage.tsx`（清除按钮 + AlertDialog + 导入导出）、`scripts/verify.mjs`（两条新用例 + 修配图用例覆盖 localStorage 的老问题）、`feature_list.json`、`progress.md`
- 生成：`build/verify/28-answer-history.png`、`29-clear-records.png`、`07-profile.png`

## 下一步

1. 门禁绿后提交本次改动（只暂存上面列出的文件），推送并取 CI 回执：`gh run list --limit 1 --json headSha,conclusion`。
2. 线上校验：打开 https://cheshiping.github.io/IT-practicing/ 390px，重做同组题应出现留痕条；「我的」页应能看到「清除答题记录」。
3. 用户若反馈留痕条文案/位置不合适，按 `data-last-answer` 定位调整；若反馈清除范围不对，改 `clearAnswerRecords`。

## 复现命令

- `npm run check` → 退出码 0，35 步全 OK，无控制台错误。
- 先红证据：实现前两条新用例分别 FAIL（`[data-last-answer]` 找不到、笔记/收藏未就绪）。
