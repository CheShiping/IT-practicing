import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Layers, Loader2 } from "lucide-react";
import { PageContainer, TopBar } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/common/Primitives";
import { useTopicIndex } from "@/data/hooks";
import { LibrarySegments } from "./Segments";

/**
 * 专项册目录。四册同源（docx/题库 的扫描件），只有真正转录校对完的那册才可点；
 * 未上线的显式标「待上线」，不用占位题充数。
 */
export default function TopicsPage() {
  const navigate = useNavigate();
  const { index, error } = useTopicIndex();
  const ready = index?.topics.filter((t) => t.status === "ready") ?? [];
  const total = ready.reduce((a, t) => a + t.questionCount, 0);

  return (
    <div className="min-h-dvh">
      <TopBar
        title="专项背诵"
        kicker={index ? `已上线 ${ready.length} 册 · ${total} 题` : "按题型成册，整册背"}
        back={() => navigate("/library", { replace: true })}
        right={<LibrarySegments active="topic" />}
      />

      <PageContainer className="pt-5">
        {error ? (
          <EmptyState title="专项册加载失败" description={error} />
        ) : !index ? (
          <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-ink-3">
            <Loader2 className="size-4 animate-spin" aria-hidden /> 加载中…
          </div>
        ) : (
          <ul className="space-y-2.5">
            {index.topics.map((t) => {
              const isReady = t.status === "ready";
              const body = (
                <>
                  <div className="flex items-center gap-2">
                    <span
                      className={`num flex size-7 shrink-0 items-center justify-center rounded-[8px] text-[11px] font-extrabold ${
                        isReady ? "bg-azure text-white" : "bg-shell-2 text-ink-3"
                      }`}
                    >
                      {String(t.questionCount).padStart(2, "0")}
                    </span>
                    <span className="truncate text-[14.5px] font-extrabold text-ink">{t.title}</span>
                    <span
                      className={`num ml-auto shrink-0 rounded-[6px] px-1.5 py-0.5 text-[10px] font-bold ${
                        isReady ? "bg-green-tint text-green-ink" : "bg-shell text-ink-3"
                      }`}
                    >
                      {isReady ? "已上线" : "待上线"}
                    </span>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-5 text-ink-3">
                    {t.groupCount} 个板块{t.note ? ` · ${t.note}` : ""}
                  </p>
                  {isReady ? (
                    <span className="mt-2.5 inline-flex items-center gap-1 text-[12px] font-bold text-azure">
                      进入背诵 <ArrowRight className="size-3.5" aria-hidden />
                    </span>
                  ) : null}
                </>
              );

              return (
                <li key={t.id}>
                  {isReady ? (
                    <Link
                      to={`/topics/${t.id}`}
                      className="card block p-3.5 transition-shadow hover:shadow-[var(--shadow-lift)]"
                    >
                      {body}
                    </Link>
                  ) : (
                    <div className="card border border-dashed border-shell-2 p-3.5" aria-disabled>
                      {body}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <p className="num mt-6 flex items-start gap-1.5 border-t border-shell-2 pt-3 text-[10.5px] leading-5 text-ink-3">
          <Layers className="mt-[3px] size-3 shrink-0" aria-hidden />
          <span>
            四册均来自 docx/题库 的原书扫描件；以后新增的册子若未转录完，只标状态、不预填题目。已上线册子每题可溯源到原书页码，
            原书自身编号跳号或缺口诀的地方会单独标注，不代你补。
          </span>
        </p>
      </PageContainer>
    </div>
  );
}
