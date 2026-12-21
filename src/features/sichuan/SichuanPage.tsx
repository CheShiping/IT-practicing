import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown, Loader2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageContainer, TopBar } from "@/components/layout/AppShell";
import { EmptyState } from "@/components/common/Primitives";
import { useSichuanUnits } from "@/data/hooks";
import { loadChapter } from "@/data/loader";
import type { Unit } from "@/data/types";
import { useAppStore } from "@/store/useAppStore";
import { LibrarySegments } from "@/features/topics/Segments";

const CN = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二", "十三", "十四"];

interface Group {
  chapterId: string;
  title: string;
  units: Unit[];
}

function groupByChapter(list: Unit[]): Group[] {
  const out: Group[] = [];
  const seen = new Map<string, Group>();
  for (const u of list) {
    let g = seen.get(u.chapterId);
    if (!g) {
      g = { chapterId: u.chapterId, title: u.chapterTitle, units: [] };
      seen.set(u.chapterId, g);
      out.push(g);
    }
    g.units.push(u);
  }
  return out;
}

/**
 * 四川 800 题：与「章节 / 专项」并列的大专题。
 * 按原书 14 章分小专题，章内按题型开练；答题、判分、错题、笔记全复用现有流程。
 */
export default function SichuanPage() {
  const navigate = useNavigate();
  const { units, error } = useSichuanUnits();
  const progress = useAppStore((s) => s.progress);
  const [starting, setStarting] = useState<string | null>(null);
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  // 800 题的题 id 是 sc3-p1-002 这种「页-序号」，与 unit id（sc3-single）不同前缀；
  // 已练数必须按题目真实的 sectionId 归属统计，不能猜 id 前缀。
  const [unitOf, setUnitOf] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!units) return;
    let alive = true;
    const chapterIds = [...new Set(units.map((u) => u.chapterId))];
    Promise.all(chapterIds.map((id) => loadChapter(id)))
      .then((chapters) => {
        if (!alive) return;
        const map: Record<string, string> = {};
        for (const c of chapters) {
          for (const q of c.questions) if (q.sectionId) map[q.id] = q.sectionId;
        }
        setUnitOf(map);
      })
      .catch(() => alive && setUnitOf({}));
    return () => {
      alive = false;
    };
  }, [units]);

  const groups = useMemo(() => (units ? groupByChapter(units) : []), [units]);
  const totalQ = units?.reduce((a, u) => a + u.questionCount, 0) ?? 0;

  const doneOf = (list: Unit[]) =>
    list.reduce(
      (a, u) => a + Object.keys(progress).filter((k) => unitOf[k] === u.id).length,
      0,
    );

  async function start(unit: Unit) {
    if (starting) return;
    setStarting(unit.id);
    try {
      const chapter = await loadChapter(unit.chapterId);
      const questions = chapter.questions.filter((q) => q.sectionId === unit.id);
      if (!questions.length) {
        setStarting(null);
        alert("该小节暂无可用题目");
        return;
      }
      const id = `s_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
      useAppStore.getState().startSession({
        id,
        unitIds: [unit.id],
        chapterIds: [unit.chapterId],
        mode: "quiz",
        title: `${unit.chapterTitle} · ${unit.title}`,
        questionIds: questions.map((q) => q.id),
        index: 0,
        answers: {},
        revealed: {},
        results: {},
        startedAt: Date.now(),
      });
      navigate(`/quiz/${id}`);
    } catch (e) {
      setStarting(null);
      alert(String(e));
    }
  }

  return (
    <div className="min-h-dvh">
      <TopBar
        title="四川 800 题"
        kicker={`原书 14 章 · ${totalQ} 题 · 含答案解析`}
        back={() => navigate("/library", { replace: true })}
        right={<LibrarySegments active="sichuan" />}
      />

      <PageContainer className="pt-4">
        <p className="mb-3 flex items-start gap-1.5 rounded-[10px] bg-yellow/25 px-3 py-2 text-[11px] leading-5 text-ink-2">
          <TriangleAlert className="mt-[2px] size-3 shrink-0" aria-hidden />
          <span>
            源自《四川800题·答案+解析》，实际收录 1060 题。148 题的插图按原书扫描裁出，点开可放大。
            原书未给答案的 22 题已标注，不代答。
          </span>
        </p>

        {error ? (
          <EmptyState title="800题加载失败" description={error} />
        ) : !units ? (
          <div className="flex items-center justify-center gap-2 py-16 text-[13px] text-ink-3">
            <Loader2 className="size-4 animate-spin" aria-hidden /> 加载中…
          </div>
        ) : (
          groups.map((g, gi) => {
            const done = doneOf(g.units);
            const total = g.units.reduce((a, u) => a + u.questionCount, 0);
            const isOpen = !closed[g.chapterId];
            return (
              <section key={g.chapterId} data-sc-chapter={g.chapterId} className={gi ? "mt-4" : undefined}>
                <button
                  type="button"
                  onClick={() => setClosed((o) => ({ ...o, [g.chapterId]: !o[g.chapterId] }))}
                  aria-expanded={isOpen}
                  className="flex w-full items-baseline gap-2 border-b border-shell-2 pb-2 text-left"
                >
                  <h2 className="text-[13.5px] font-bold tracking-tight text-ink">
                    <span className="num mr-1.5 text-azure">第{CN[gi]}章</span>
                    {g.title}
                  </h2>
                  <span className="num ml-auto shrink-0 text-[11px] text-ink-3">
                    {total} 题 · 已练 {done}
                  </span>
                  <ChevronDown
                    className={`size-3.5 shrink-0 text-ink-3 transition-transform ${isOpen ? "rotate-180" : ""}`}
                    aria-hidden
                  />
                </button>
                <div className={isOpen ? "space-y-2 pt-2.5" : "hidden"}>
                  {g.units.map((u) => {
                    const doneCount = Object.keys(progress).filter(
                      (k) => unitOf[k] === u.id,
                    ).length;
                    const pct = u.questionCount
                      ? Math.round((doneCount / u.questionCount) * 100)
                      : 0;
                    return (
                      <li key={u.id} className="card flex list-none items-center gap-3 p-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline gap-2">
                            <span className="truncate text-[14px] text-ink">{u.title}</span>
                            <span className="num ml-auto shrink-0 text-[10.5px] text-ink-3">
                              {u.autoJudged ? "自动判分" : "参考答案自评"}
                            </span>
                          </div>
                          <div className="num mt-1 flex items-center gap-2 text-[11px] text-ink-3">
                            <span>{u.questionCount} 题 · 已练 {doneCount}</span>
                            <span className="h-[3px] w-14 bg-shell-2">
                              <span className="block h-full bg-azure" style={{ width: `${pct}%` }} />
                            </span>
                          </div>
                        </div>
                        <Button
                          size="sm"
                          className="press h-8 shrink-0 rounded-[10px] border border-azure bg-paper px-3 text-[12.5px] font-semibold text-azure hover:bg-[#e9f6ff] active:translate-y-px"
                          disabled={!!starting}
                          onClick={() => void start(u)}
                        >
                          {starting === u.id ? (
                            <Loader2 className="size-3.5 animate-spin" aria-hidden />
                          ) : (
                            "开始"
                          )}
                        </Button>
                      </li>
                    );
                  })}
                </div>
              </section>
            );
          })
        )}

        <p className="num mt-8 border-t border-shell-2 pt-3 text-[10.5px] leading-5 text-ink-3">
          题号按原书每章从 1 计，页面可溯源到原书页码 · 选择题自动判分，填空与主观题给参考答案自评
        </p>
      </PageContainer>
    </div>
  );
}
