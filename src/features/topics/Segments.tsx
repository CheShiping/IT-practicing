import { Link } from "react-router-dom";

/**
 * 题库页顶部分段：章节刷题 / 专项背诵。
 * 两套目录是并列的，不塞进同一棵树——章节按知识点，专项按题型成册。
 */
export function LibrarySegments({ active }: { active: "chapter" | "topic" }) {
  const base = "px-2.5 py-1 text-[12px] transition-colors";
  return (
    <div
      className="flex shrink-0 items-center overflow-hidden rounded-[10px] border border-shell-2"
      role="group"
      aria-label="题库分区"
    >
      <Link
        to="/library"
        aria-current={active === "chapter" ? "page" : undefined}
        className={`${base} ${
          active === "chapter" ? "bg-ink font-semibold text-white" : "bg-paper text-ink-2"
        }`}
      >
        章节
      </Link>
      <Link
        to="/topics"
        aria-current={active === "topic" ? "page" : undefined}
        className={`${base} ${
          active === "topic" ? "bg-ink font-semibold text-white" : "bg-paper text-ink-2"
        }`}
      >
        专项
      </Link>
    </div>
  );
}
