import { Link, useNavigate, useParams } from "react-router-dom";
import { Loader2, Printer, Sparkles, TriangleAlert } from "lucide-react";
import { PageContainer, TopBar } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/common/Primitives";
import { QuestionFigure } from "@/components/common/QuestionFigure";
import { useTopic } from "@/data/hooks";
import type { TopicQuestion } from "@/data/types";

/** 整册速览：全部题铺一页，屏幕双栏、打印单栏；用于通读与考前过一遍 */
const SUB = /^(优点|缺点|首先|其次|最后|如|各级|注)/;

function Entry({ q }: { q: TopicQuestion }) {
  return (
    <article className="card min-w-0 break-inside-avoid break-words p-3.5 print:rounded-none print:border-b print:border-shell-2 print:shadow-none">
      <div className="flex items-baseline gap-2">
        <span className="num shrink-0 text-[11px] font-extrabold text-azure">
          {String(q.no).padStart(2, "0")}
        </span>
        <h3 className="min-w-0 text-[14px] leading-[1.5] font-extrabold break-words text-ink">
          {q.title}
        </h3>
      </div>

      {q.answer ? (
        <div className="mt-2 rounded-[8px] bg-shell px-2.5 py-1.5 print:bg-transparent print:px-0">
          <span className="text-[9.5px] font-bold tracking-wide text-ink-3">答案</span>
          {q.derived ? (
            <span className="num ml-1.5 rounded-[4px] bg-[#fff8e6] px-1 py-0.5 text-[9px] font-bold text-[#8a5b00]">
              本站补算
            </span>
          ) : null}
          <p className="num text-[14px] leading-6 font-extrabold break-words text-ink">{q.answer}</p>
        </div>
      ) : null}

      {q.require?.length ? (
        <ul className="mt-2 space-y-0.5 border-l-2 border-shell-2 pl-2">
          {q.require.map((r) => (
            <li key={r} className="text-[12px] leading-[1.7] break-words text-ink-2">
              {r}
            </li>
          ))}
        </ul>
      ) : null}

      {q.intro ? <p className="mt-2 text-[13px] leading-6 text-ink-2">{q.intro}</p> : null}

      {q.lines?.length ? (
        <ul className="mt-1.5 space-y-1">
          {q.lines.map((line, i) => (
            <li
              key={`${q.id}-${i}`}
              className={
                SUB.test(line)
                  ? "pl-[1.4em] text-[12px] leading-[1.7] text-ink-3"
                  : "text-[13px] leading-[1.7] text-ink-2"
              }
            >
              {line}
            </li>
          ))}
        </ul>
      ) : null}

      {(q.figs ?? []).map((f) => (
        <QuestionFigure
          key={f.src}
          figure={f}
          alt={q.title}
          className="mt-2.5 print:break-inside-avoid"
        />
      ))}

      {q.note ? <p className="mt-2 text-[11px] leading-5 text-ink-3">{q.note}</p> : null}

      {q.flags?.map((f) => (
        <p key={f} className="mt-2 flex items-start gap-1.5 text-[10.5px] leading-5 text-[#8a5b00]">
          <TriangleAlert className="mt-[2px] size-3 shrink-0" aria-hidden />
          <span>{f}</span>
        </p>
      ))}

      {q.mn ? (
        <p className="mt-2 inline-flex items-start gap-1.5 rounded-[8px] bg-yellow px-2 py-1 text-[12px] leading-5 font-extrabold text-ink print:bg-[#f2f2f2]">
          <Sparkles className="mt-[2px] size-3 shrink-0" aria-hidden />
          <span>
            {q.mn.k}：{q.mn.t}
          </span>
        </p>
      ) : null}

      <p className="num mt-1.5 text-[9.5px] text-ink-3/70">原书 p{q.page}</p>
    </article>
  );
}

export default function ReadPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { topic, error } = useTopic(id);
  const goTopic = () => navigate(id ? `/topics/${id}` : "/topics", { replace: true });

  if (error) {
    return (
      <div className="min-h-dvh">
        <TopBar title="速览" back={goTopic} />
        <PageContainer className="pt-6">
          <EmptyState title="加载失败" description={error} />
        </PageContainer>
      </div>
    );
  }

  if (!topic) {
    return (
      <div className="min-h-dvh">
        <TopBar title="速览" back={goTopic} />
        <PageContainer className="pt-6">
          <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-ink-3">
            <Loader2 className="size-4 animate-spin" aria-hidden /> 加载中…
          </div>
        </PageContainer>
      </div>
    );
  }

  return (
    <div className="min-h-dvh">
      <div className="print:hidden">
        <TopBar
          title={`${topic.title} · 速览`}
          kicker={`${topic.questions.length} 题 · ${topic.groups.length} 个板块 · 可搜索可打印`}
          back={goTopic}
          right={
            <button
              type="button"
              onClick={() => window.print()}
              className="flex shrink-0 items-center gap-1 rounded-[10px] border border-shell-2 bg-paper px-2.5 py-1 text-[12px] font-bold text-ink-2"
            >
              <Printer className="size-3.5" aria-hidden />
              打印
            </button>
          }
        />
      </div>

      <PageContainer className="pt-4 print:max-w-none print:px-0">
        <div className="mb-3 hidden print:block">
          <h1 className="text-[18px] font-extrabold text-ink">{topic.title}</h1>
          <p className="num text-[11px] text-ink-3">
            {topic.questions.length} 题 · 原书 {topic.pageCount} 页 · 图表为原书截图
          </p>
        </div>

        {topic.derivedNote ? (
          <p className="mb-3 flex items-start gap-1.5 rounded-[10px] bg-[#fff8e6] px-3 py-2 text-[11px] leading-5 text-[#8a5b00] print:hidden">
            <TriangleAlert className="mt-[2px] size-3 shrink-0" aria-hidden />
            <span>{topic.derivedNote}</span>
          </p>
        ) : null}

        {topic.groups.map((g) => {
          const qs = topic.questions.filter((q) => q.g === g.id);
          if (!qs.length) return null;
          return (
            <section key={g.id} className="mb-5">
              <div className="mb-2 flex items-baseline gap-2 border-b border-ink pb-1.5">
                <h2 className="text-[13px] font-bold tracking-tight text-ink">
                  <span className="num mr-1.5 text-azure">
                    {String(g.order).padStart(2, "0")}
                  </span>
                  {g.title}
                </h2>
                <span className="num ml-auto text-[10.5px] text-ink-3">
                  {qs.length} 题{g.weight ? ` · 占 ${g.weight}` : ""}
                </span>
              </div>

              {g.method?.length ? (
                <ul className="mb-2.5 space-y-0.5 rounded-[10px] bg-shell px-3 py-2 print:bg-transparent print:px-0">
                  {g.method.map((m) => (
                    <li key={m} className="text-[11.5px] leading-[1.7] text-ink-2">
                      · {m}
                    </li>
                  ))}
                </ul>
              ) : null}

              {g.figs?.length ? (
                <div className="mb-2.5 grid gap-2 md:grid-cols-2 print:block">
                  {g.figs.map((f) => (
                    <QuestionFigure key={f.src} figure={f} alt={g.title} />
                  ))}
                </div>
              ) : null}

              <div className="grid gap-2.5 md:grid-cols-2 print:block print:gap-0">
                {qs.map((q) => (
                  <Entry key={q.id} q={q} />
                ))}
              </div>
            </section>
          );
        })}

        <div className="mt-6 flex items-center justify-between border-t border-shell-2 pt-3 print:hidden">
          <Link to={`/topics/${topic.id}`} className="text-[12px] font-bold text-azure">
            回板块列表
          </Link>
          <span className="num text-[10.5px] text-ink-3">图表点开看大图；打印走单栏</span>
        </div>
      </PageContainer>
    </div>
  );
}
