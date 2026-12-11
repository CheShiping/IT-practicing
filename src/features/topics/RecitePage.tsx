import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, Check, Loader2, RotateCcw, Sparkles, TriangleAlert } from "lucide-react";
import { PageContainer, TopBar } from "@/components/layout/AppShell";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/common/Primitives";
import { QuestionFigure } from "@/components/common/QuestionFigure";
import { useTopic } from "@/data/hooks";
import { useAppStore } from "@/store/useAppStore";
import type { TopicQuestion } from "@/data/types";

/** 以「优点：」「缺点：」「首先，」这类行起头的，是补充说明而不是要点，压一档字号 */
const SUB = /^(优点|缺点|首先|其次|最后|如|各级|注)/;

export default function RecitePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const g = params.get("g");
  const { topic, error } = useTopic(id);

  /** 返回一律回到册页，且用 replace 吃掉当前这一层：
      否则从题目退出去会先回到上一个题/上一屏，得连点好几次才出得来 */
  const goTopic = () => navigate(id ? `/topics/${id}` : "/topics", { replace: true });

  const recite = useAppStore((s) => s.recite);
  const markRecite = useAppStore((s) => s.markRecite);

  const [list, setList] = useState<TopicQuestion[]>([]);
  const [idx, setIdx] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [done, setDone] = useState(false);
  /** 切题方向，用来选左滑还是右滑入场；0 表示首帧不动画 */
  const [slideDir, setSlideDir] = useState(0);
  const swipeStart = useRef<{ x: number; y: number; id: number } | null>(null);

  useEffect(() => {
    if (!topic) return;
    const all = topic.questions;
    // 自评会改 recite，而 recite 又决定「要再看」队列取哪几题：
    // 进组时读一次快照，之后标记不再抽走当前题
    const snapshot = useAppStore.getState().recite;
    const next =
      !g || g === "all"
        ? all
        : g === "review"
          ? all.filter((q) => snapshot[q.id] === "review")
          : all.filter((q) => q.g === g);
    setList(next);
    setIdx(0);
    setRevealed(false);
    setDone(false);
  }, [topic, g]);

  const q = list[idx];
  const group = topic?.groups.find((x) => x.id === q?.g);
  const title = g === "review" ? "再看一遍" : (group?.title ?? topic?.title ?? "背题");

  const go = useCallback(
    (delta: number) => {
      const next = Math.min(list.length - 1, Math.max(0, idx + delta));
      if (next === idx) return;
      setSlideDir(delta);
      setIdx(next);
      setRevealed(false);
    },
    [idx, list.length],
  );

  /** 触屏左右滑切题：只认 touch/pen，鼠标拖拽仍交给浏览器选字与滚动 */
  function onSwipeStart(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" || !e.isPrimary) return;
    swipeStart.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
  }

  function onSwipeEnd(e: React.PointerEvent<HTMLDivElement>) {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (!start || start.id !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    // 横向要够远，且明显大于纵向位移，才不抢页面上下滚动
    if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    go(dx < 0 ? 1 : -1);
  }

  const judge = useCallback(
    (state: "known" | "review") => {
      if (!q) return;
      markRecite(q.id, state);
      if (idx + 1 >= list.length) {
        setDone(true);
        window.scrollTo({ top: 0 });
      } else {
        setIdx(idx + 1);
        setSlideDir(1);
        setRevealed(false);
        window.scrollTo({ top: 0 });
      }
    },
    [idx, list.length, markRecite, q],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === " " && !revealed) {
        e.preventDefault();
        setRevealed(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, revealed]);

  const knownCount = useMemo(() => list.filter((x) => recite[x.id] === "known").length, [list, recite]);
  const reviewCount = list.length - knownCount;

  if (error) {
    return (
      <div className="min-h-dvh">
        <TopBar title="背题" back={goTopic} />
        <PageContainer className="pt-6">
          <EmptyState title="加载失败" description={error} />
        </PageContainer>
      </div>
    );
  }

  if (!topic) {
    return (
      <div className="min-h-dvh">
        <TopBar title="背题" back={goTopic} />
        <PageContainer className="pt-6">
          <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-ink-3">
            <Loader2 className="size-4 animate-spin" aria-hidden /> 加载中…
          </div>
        </PageContainer>
      </div>
    );
  }

  if (!list.length) {
    return (
      <div className="min-h-dvh">
        <TopBar title={title} back={goTopic} />
        <PageContainer className="pt-6">
          <EmptyState
            title="这一组没有待背的题"
            description={
              g === "review"
                ? "上次标「再看一遍」的题都已经过关了。"
                : "该板块暂无题目，回上一级换一组试试。"
            }
            action={
              <Link to={`/topics/${topic.id}`}>
                <Button className="rounded-[12px] bg-azure text-white">回板块列表</Button>
              </Link>
            }
          />
        </PageContainer>
      </div>
    );
  }

  if (done) {
    return (
      <div className="min-h-dvh">
        <TopBar title={title} back={goTopic} />
        <PageContainer className="pt-6">
          <div className="card p-5 text-center">
            <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-green-tint">
              <Check className="size-6 text-green-ink" aria-hidden />
            </span>
            <h2 className="mt-3 text-[17px] font-extrabold text-ink">这一组过完了</h2>
            <p className="num mt-1 text-[12px] text-ink-3">
              共 {list.length} 题 · 记住 {knownCount} · 要再看 {reviewCount}
            </p>
            <div className="mt-4 space-y-2">
              <Button
                className="h-11 w-full rounded-[12px] bg-yellow text-[14px] font-extrabold text-ink shadow-[0_3px_0_var(--yellow-deep)] active:translate-y-[2px]"
                onClick={() => {
                  setIdx(0);
                  setDone(false);
                  setRevealed(false);
                }}
              >
                再过一遍
              </Button>
              {reviewCount ? (
                <Button
                  variant="outline"
                  className="h-10 w-full rounded-[12px] border-shell-2 text-[13px] font-bold text-ink-2"
                  onClick={() => navigate(`/topics/${topic.id}/recite?g=${g ?? "all"}`)}
                >
                  只刷没记住的
                </Button>
              ) : null}
              <Button
                variant="ghost"
                className="h-10 w-full rounded-[12px] text-[12.5px] font-bold text-ink-3"
                onClick={goTopic}
              >
                回板块列表
              </Button>
            </div>
          </div>
        </PageContainer>
      </div>
    );
  }

  const stemFigs = (q.figs ?? []).filter((f) => f.role === "stem");
  const answerFigs = (q.figs ?? []).filter((f) => f.role === "answer");
  const mine = recite[q.id];

  return (
    <div className="min-h-dvh overflow-x-clip">
      <TopBar
        title={title}
        kicker={`${idx + 1} / ${list.length} · 已记住 ${knownCount}`}
        back={goTopic}
      />

      <PageContainer className="pt-4 pb-28">
        {/* 细进度条 */}
        <div className="mb-3 flex items-center gap-2">
          <span className="h-[4px] flex-1 overflow-hidden bg-shell-2">
            <span
              className="block h-full bg-azure transition-[width] duration-300"
              style={{ width: `${((idx + 1) / list.length) * 100}%` }}
            />
          </span>
          <span className="num shrink-0 text-[10.5px] font-bold text-ink-3">
            {Math.round(((idx + 1) / list.length) * 100)}%
          </span>
        </div>

        {group?.method?.length ? (
          <details className="card mb-2.5 p-0">
            <summary className="flex cursor-pointer list-none items-center gap-2 px-3.5 py-2.5 text-[12px] font-bold text-ink-2">
              <span className="num rounded-[6px] bg-yellow px-1.5 py-0.5 text-[10px] font-extrabold text-ink">
                {topic.methodLabel ?? "公式"}
              </span>
              本组{topic.methodLabel ?? "公式"}与方法
              <span className="num ml-auto text-[10.5px] font-medium text-ink-3">先过一遍再算</span>
            </summary>
            <ul className="space-y-1 px-3.5 pb-3.5">
              {group.method.map((m) => (
                <li key={m} className="text-[12.5px] leading-[1.7] text-ink-2">
                  {m}
                </li>
              ))}
            </ul>
            {group.figs?.length ? (
              <div className="space-y-2 px-3.5 pb-3.5">
                {group.figs.map((f) => (
                  <QuestionFigure key={f.src} figure={f} alt={group.title} />
                ))}
              </div>
            ) : null}
          </details>
        ) : null}

        {/* 整卡作为滑动单元：切题只做水平滑入，底部判定条不跟着动 */}
        <div
          key={`${q.id}-${idx}`}
          data-recite-slide
          onPointerDown={onSwipeStart}
          onPointerUp={onSwipeEnd}
          className={`touch-pan-y ${
            slideDir > 0 ? "slide-in-right" : slideDir < 0 ? "slide-in-left" : ""
          }`}
        >
        <article className="card p-4">
          <div className="flex items-center gap-2">
            <span className="num flex h-6 items-center rounded-[6px] bg-ink px-1.5 text-[10.5px] font-extrabold text-white">
              第 {q.no} 题
            </span>
            {mine === "known" ? (
              <span className="num rounded-[6px] bg-green-tint px-1.5 py-0.5 text-[10px] font-bold text-green-ink">
                已记住
              </span>
            ) : mine === "review" ? (
              <span className="num rounded-[6px] bg-red-tint px-1.5 py-0.5 text-[10px] font-bold text-red">
                要再看
              </span>
            ) : null}
            <span className="num ml-auto shrink-0 text-[10px] text-ink-3">原书 p{q.page}</span>
          </div>

          <h2 className="mt-2.5 text-[17px] leading-[1.5] font-extrabold tracking-tight break-words text-ink">
            {q.title}
          </h2>

          {stemFigs.map((f) => (
            <QuestionFigure key={f.src} figure={f} alt={q.title} className="mt-3" />
          ))}

          {!revealed ? (
            <button
              type="button"
              onClick={() => setRevealed(true)}
              className="press-active mt-4 flex h-11 w-full items-center justify-center gap-1.5 rounded-[12px] bg-yellow text-[14px] font-extrabold text-ink shadow-[0_3px_0_var(--yellow-deep)] active:translate-y-[2px]"
            >
              先在心里答一遍，再对答案
            </button>
          ) : (
            <div className="mt-4 border-t border-dashed border-shell-2 pt-3.5">
              {q.require?.length ? (
                <div className="mb-2.5 rounded-[10px] border border-shell-2 px-3 py-2">
                  <p className="text-[10.5px] font-bold tracking-wide text-ink-3">操作要求</p>
                  <ul className="mt-1 space-y-0.5">
                    {q.require.map((r) => (
                      <li key={r} className="text-[12.5px] leading-[1.7] text-ink-2">
                        {r}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {q.answer ? (
                <div className="rounded-[10px] bg-shell px-3 py-2.5">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10.5px] font-bold tracking-wide text-ink-3">答 案</span>
                    {q.derived ? (
                      <span className="num rounded-[4px] bg-[#fff8e6] px-1 py-0.5 text-[9.5px] font-bold text-[#8a5b00]">
                        本站补算
                      </span>
                    ) : null}
                  </div>
                  <p className="num mt-1 text-[15.5px] leading-6 font-extrabold break-words text-ink">
                    {q.answer}
                  </p>
                </div>
              ) : null}

              {q.answer && q.lines?.length ? (
                <p className="mt-2.5 text-[10.5px] font-bold tracking-wide text-ink-3">解题过程</p>
              ) : null}

              {q.intro ? (
                <p className="text-[14px] leading-7 text-ink-2">{q.intro}</p>
              ) : null}

              {q.lines?.length ? (
                <ul className="mt-2 space-y-1.5">
                  {q.lines.map((line, i) => {
                    const sub = SUB.test(line);
                    return (
                      <li
                        key={`${q.id}-${i}`}
                        className={
                          sub
                            ? "pl-[1.4em] text-[12.5px] leading-6 text-ink-3"
                            : "text-[14.5px] leading-[1.75] text-ink"
                        }
                      >
                        {line}
                      </li>
                    );
                  })}
                </ul>
              ) : null}

              {answerFigs.map((f) => (
                <QuestionFigure key={f.src} figure={f} alt={q.title} className="mt-3" />
              ))}

              {q.note ? (
                <p className="mt-2.5 text-[11.5px] leading-5 text-ink-3">{q.note}</p>
              ) : null}

              {q.flags?.map((f) => (
                <p
                  key={f}
                  className="mt-2 flex items-start gap-1.5 rounded-[8px] bg-[#fff8e6] px-2 py-1.5 text-[11px] leading-5 text-[#8a5b00]"
                >
                  <TriangleAlert className="mt-[2px] size-3 shrink-0" aria-hidden />
                  <span>{f}</span>
                </p>
              ))}

              {q.mn ? (
                <p className="mt-3 flex items-start gap-1.5 rounded-[10px] bg-yellow px-2.5 py-2 text-[13px] leading-6 font-extrabold text-ink">
                  <Sparkles className="mt-[3px] size-3.5 shrink-0" aria-hidden />
                  <span>
                    {q.mn.k}：{q.mn.t}
                  </span>
                </p>
              ) : null}
            </div>
          )}
        </article>
        </div>

        {/* 判定：两个按钮常驻底部，手机单手够得到 */}
        <div className="sticky bottom-0 mt-3 bg-shell/0 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-[2px]">
          <div className="flex gap-2">
            <Button
              variant="outline"
              className="h-11 flex-1 rounded-[12px] border-shell-2 bg-paper text-[13.5px] font-bold text-ink-2"
              onClick={() => judge("review")}
            >
              <RotateCcw className="mr-1 size-3.5" aria-hidden />
              再看一遍
            </Button>
            <Button
              className="h-11 flex-[1.2] rounded-[12px] bg-green-bright text-[13.5px] font-extrabold text-[#143d30] active:translate-y-px"
              onClick={() => judge("known")}
            >
              <Check className="mr-1 size-3.5" aria-hidden />
              记住了
            </Button>
          </div>
          <div className="mt-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => go(-1)}
              disabled={idx === 0}
              className="num flex items-center gap-1 px-1 text-[11.5px] font-bold text-ink-3 disabled:opacity-40"
            >
              <ArrowLeft className="size-3.5" aria-hidden /> 上一题
            </button>
            <span className="num text-[10px] text-ink-3/70">左右滑动切题 · 桌面端可用 ← →</span>
            <button
              type="button"
              onClick={() => go(1)}
              disabled={idx + 1 >= list.length}
              className="num flex items-center gap-1 px-1 text-[11.5px] font-bold text-ink-3 disabled:opacity-40"
            >
              下一题 <ArrowRight className="size-3.5" aria-hidden />
            </button>
          </div>
        </div>
      </PageContainer>
    </div>
  );
}
