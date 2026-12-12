import { Link } from "react-router-dom";

/**
 * 题库页顶部分段：章节 / 专项 / 800题。
 * 三套目录并列——章节按江西考纲知识点，专项按题型成册，800题按四川原书 14 章。
 */
export function LibrarySegments({ active }: { active: "chapter" | "topic" | "sichuan" }) {
  const base = "px-2.5 py-1 text-[12px] transition-colors";
  const item = (to: string, key: "chapter" | "topic" | "sichuan", label: string) => (
    <Link
      to={to}
      aria-current={active === key ? "page" : undefined}
      className={`${base} ${
        active === key ? "bg-ink font-semibold text-white" : "bg-paper text-ink-2"
      }`}
    >
      {label}
    </Link>
  );
  return (
    <div
      className="flex shrink-0 items-center overflow-hidden rounded-[10px] border border-shell-2"
      role="group"
      aria-label="题库分区"
    >
      {item("/library", "chapter", "章节")}
      {item("/topics", "topic", "专项")}
      {item("/sichuan", "sichuan", "800题")}
    </div>
  );
}
