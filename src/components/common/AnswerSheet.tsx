import { cn } from "cn";

export interface SheetItem {
  no: number;
  state: "correct" | "wrong" | "unanswered" | "current";
  /**
   * 上一次作答结果（true 答对 / false 答错）。
   * 本次尚未判定的格子用它标出历史对错，方便回头找错题；本次已判定的以本次为准。
   */
  lastResult?: boolean;
}

export interface SheetGroup {
  title: string;
  items: SheetItem[];
}

/**
 * 答题卡：密排的小方格。答对填绿，答错填红，当前题描黄。
 * 本次还没做但历史上做过的题，用浅绿/浅红底标出上次对错。
 * 格子是屏幕上能点得动的最小单位，44px 以下不做主操作。
 */
export function AnswerSheet({
  groups,
  onJump,
}: {
  groups: SheetGroup[];
  onJump: (no: number) => void;
}) {
  return (
    <div className="space-y-5">
      {groups.map((g) => {
        const hasHistory = g.items.some((it) => showsHistory(it) && it.lastResult !== undefined);
        const legends = (
          <>
            <Legend className="bg-green-bright" label="答对" />
            <Legend className="bg-red" label="答错" />
            {hasHistory ? (
              <>
                <Legend
                  className="bg-[#e6f6ef] ring-1 ring-green-bright/55 ring-inset"
                  label="上次答对"
                />
                <Legend
                  className="bg-red-tint ring-1 ring-red/45 ring-inset"
                  label="上次答错"
                />
              </>
            ) : null}
            <Legend className="bg-paper border-2 border-shell-2" label="未答" />
          </>
        );
        return (
          <section key={g.title}>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="min-w-0 truncate text-[12.5px] font-extrabold text-ink">{g.title}</h3>
              {hasHistory ? null : (
                <ul className="flex shrink-0 items-center gap-3 text-[10.5px] font-semibold text-ink-3">
                  {legends}
                </ul>
              )}
            </div>
            {hasHistory ? (
              <ul className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] font-semibold text-ink-3">
                {legends}
              </ul>
            ) : null}
            <ul className="grid grid-cols-6 gap-2 sm:grid-cols-8">
              {g.items.map((it) => {
                const history = showsHistory(it) ? it.lastResult : undefined;
                const stateLabel =
                  it.state === "correct"
                    ? "答对"
                    : it.state === "wrong"
                      ? "答错"
                      : it.state === "current"
                        ? "当前"
                        : "未答";
                const historyLabel =
                  history === undefined ? "" : history ? "，上次答对" : "，上次答错";
                return (
                  <li key={it.no}>
                    <button
                      type="button"
                      onClick={() => onJump(it.no)}
                      aria-label={`第 ${it.no} 题，${stateLabel}${historyLabel}`}
                      aria-current={it.state === "current" ? "true" : undefined}
                      className={cn(
                        "num flex h-11 w-full items-center justify-center rounded-[10px] text-[12px] font-bold transition-colors",
                        it.state === "unanswered" &&
                          history === undefined &&
                          "bg-paper text-ink-3 shadow-[0_1px_0_rgba(12,26,40,.04)] hover:bg-shell",
                        it.state === "correct" && "bg-green-bright text-[#143d30] hover:brightness-110",
                        it.state === "wrong" && "bg-red text-white hover:brightness-110",
                        history === true &&
                          "bg-[#e6f6ef] text-green-ink ring-1 ring-green-bright/55 ring-inset hover:brightness-[0.98]",
                        history === false &&
                          "bg-red-tint text-red ring-1 ring-red/45 ring-inset hover:brightness-[0.98]",
                        it.state === "current" && "outline-3 outline-offset-1 outline-yellow",
                      )}
                    >
                      {it.no}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

/** 本次尚未判定的格子才展示历史对错（当前题若本次没答也算） */
function showsHistory(it: SheetItem) {
  return it.state === "unanswered" || it.state === "current";
}

function Legend({ className, label }: { className?: string; label: string }) {
  return (
    <li className="flex items-center gap-1.5">
      <span aria-hidden className={cn("size-2.5 rounded-[10px]", className)} />
      {label}
    </li>
  );
}
