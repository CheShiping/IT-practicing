import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowRight,
  BookOpenCheck,
  Eye,
  Loader2,
  Printer,
  RotateCcw,
  TriangleAlert,
} from "lucide-react";
import { PageContainer, TopBar } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/common/Primitives";
import { QuestionFigure } from "@/components/common/QuestionFigure";
import { useTopic } from "@/data/hooks";
import { useAppStore } from "@/store/useAppStore";
import { useHydrated } from "@/data/hooks";

/** 一册专项：按册内板块分组推进，每组单独进度；另给整册速览入口 */
export default function TopicPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { topic, error } = useTopic(id);
  const recite = useAppStore((s) => s.recite);
  const hydrated = useHydrated();

  const total = topic?.questions.length ?? 0;
  const known = topic
    ? topic.questions.filter((q) => hydrated && recite[q.id] === "known").length
    : 0;
  const reviewList = topic ? topic.questions.filter((q) => recite[q.id] === "review") : [];

  return (
    <div className="min-h-dvh">
      <TopBar
        title={topic?.title ?? "专项背诵"}
        kicker={topic ? `${total} 题 · ${topic.groups.length} 个板块 · 已背 ${known}` : undefined}
        back={() => navigate("/topics", { replace: true })}
      />

      <PageContainer className="pt-5">
        {error ? (
          <EmptyState title="专项册加载失败" description={error} />
        ) : !topic ? (
          <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-ink-3">
            <Loader2 className="size-4 animate-spin" aria-hidden /> 加载中…
          </div>
        ) : (
          <>
            {topic.derivedNote ? (
              <p className="mb-3 flex items-start gap-1.5 rounded-[10px] bg-[#fff8e6] px-3 py-2 text-[11px] leading-5 text-[#8a5b00]">
                <TriangleAlert className="mt-[2px] size-3 shrink-0" aria-hidden />
                <span>{topic.derivedNote}</span>
              </p>
            ) : null}

            {/* 原书考纲表：为什么这七组、各占多少分 */}
            {topic.planFigure ? (
              <details className="card mb-3 p-0">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-3.5 py-3 text-[12.5px] font-bold text-ink-2">
                  <span className="num rounded-[6px] bg-yellow px-1.5 py-0.5 text-[10px] font-extrabold text-ink">
                    考纲
                  </span>
                  七板块分值比例（原书 p{topic.planFigure.page}）
                  <ArrowRight className="ml-auto size-3.5 text-ink-3" aria-hidden />
                </summary>
                <div className="px-3.5 pb-3.5">
                  <QuestionFigure figure={topic.planFigure} alt={topic.title} />
                </div>
              </details>
            ) : null}

            {/* 要再看：只抽上次标了「再看一遍」的题 */}
            {reviewList.length ? (
              <Link
                to={`/topics/${topic.id}/recite?g=review`}
                className="card mb-3 flex items-center gap-3 p-3.5 transition-shadow hover:shadow-[var(--shadow-lift)]"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-red-tint">
                  <RotateCcw className="size-4 text-red" aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-extrabold text-ink">再看一遍</span>
                  <span className="num mt-0.5 block text-[10.5px] text-ink-3">
                    上次有 {reviewList.length} 题没记住
                  </span>
                </span>
                <ArrowRight className="size-4 shrink-0 text-azure" aria-hidden />
              </Link>
            ) : null}

            <ul className="space-y-2.5">
              {topic.groups.map((g, gi) => {
                const qs = topic.questions.filter((q) => q.g === g.id);
                const done = qs.filter((q) => recite[q.id] === "known").length;
                const pct = qs.length ? Math.round((done / qs.length) * 100) : 0;
                return (
                  <li key={g.id} className="card p-3.5">
                    <div className="flex items-baseline gap-2">
                      <span className="num text-[11px] font-extrabold text-azure">
                        {String(gi + 1).padStart(2, "0")}
                      </span>
                      <span className="truncate text-[14px] font-extrabold text-ink">{g.title}</span>
                      {g.weight ? (
                        <span className="num ml-auto shrink-0 text-[10.5px] font-bold text-ink-3">
                          占 {g.weight}
                        </span>
                      ) : null}
                    </div>
                    <div className="num mt-1 flex items-center gap-2 text-[11px] text-ink-3">
                      <span>
                        {qs.length} 题 · 已背 {done}
                      </span>
                      {g.range ? <span className="text-ink-3/70">{g.range}</span> : null}
                      <span className="ml-auto h-[3px] w-16 bg-shell-2">
                        <span className="block h-full bg-azure" style={{ width: `${pct}%` }} />
                      </span>
                    </div>
                    <Link
                      to={`/topics/${topic.id}/recite?g=${g.id}`}
                      className="press mt-3 flex h-9 w-full items-center justify-center gap-1.5 rounded-[10px] border border-azure bg-paper text-[12.5px] font-extrabold text-azure active:translate-y-px"
                    >
                      <BookOpenCheck className="size-3.5" aria-hidden />
                      {done ? "继续背这一组" : "开始背这一组"}
                    </Link>
                  </li>
                );
              })}
            </ul>

            <Link
              to={`/topics/${topic.id}/read`}
              className="card mt-3 flex items-center gap-3 p-3.5 transition-shadow hover:shadow-[var(--shadow-lift)]"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-shell">
                <Eye className="size-4 text-ink-2" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-extrabold text-ink">整册速览</span>
                <span className="mt-0.5 block text-[10.5px] text-ink-3">
                  {total} 题铺一页 · 可搜索、可打印
                </span>
              </span>
              <Printer className="size-4 shrink-0 text-ink-3" aria-hidden />
            </Link>

            {topic.summaryFigure ? (
              <details className="card mb-3 p-0">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-3.5 py-3 text-[12.5px] font-bold text-ink-2">
                  <span className="num rounded-[6px] bg-yellow px-1.5 py-0.5 text-[10px] font-extrabold text-ink">
                    总结
                  </span>
                  四种算法对照表（原书 p{topic.summaryFigure.page}）
                  <ArrowRight className="ml-auto size-3.5 text-ink-3" aria-hidden />
                </summary>
                <div className="px-3.5 pb-3.5">
                  <QuestionFigure figure={topic.summaryFigure} alt={topic.title} />
                </div>
              </details>
            ) : null}

            <p className="num mt-6 border-t border-shell-2 pt-3 text-[10.5px] leading-5 text-ink-3">
              源自《{topic.title}》扫描件（{topic.pageCount} 页）· 每题标原书页码 · 图表为原书截图，点开可看大图
            </p>
          </>
        )}
      </PageContainer>
    </div>
  );
}
