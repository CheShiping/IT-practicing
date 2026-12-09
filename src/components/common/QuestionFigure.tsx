import { useState } from "react";
import { Expand } from "lucide-react";
import { cn } from "cn";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { QuestionFigure as FigureMeta } from "@/data/types";

function srcOf(figure: FigureMeta) {
  return `${import.meta.env.BASE_URL}${figure.src}`;
}

/**
 * 原书插图。扫描件统一白底，放在白卡上不加描边；
 * 手机端点开看大图，避免整页图把选项挤出屏幕。
 */
export function QuestionFigure({
  figure,
  alt,
  variant = "full",
  className,
}: {
  figure: FigureMeta;
  alt: string;
  variant?: "full" | "compact";
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const src = srcOf(figure);
  const compact = variant === "compact";

  return (
    <>
      <figure className={cn("card overflow-hidden", className)}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="group block w-full cursor-zoom-in bg-paper p-1.5"
          aria-label={`查看大图：${figure.caption}`}
        >
          <img
            src={src}
            alt={`${figure.caption}：${alt}`}
            width={figure.w}
            height={figure.h}
            loading="lazy"
            decoding="async"
            className={cn(
              "mx-auto w-full rounded-[14px] object-contain",
              compact ? "max-h-24" : "max-h-[300px] md:max-h-[420px]",
            )}
          />
        </button>
        <figcaption className="flex items-center gap-1.5 px-3 pb-2.5 text-[11px] font-semibold text-ink-3">
          <Expand className="size-3 shrink-0" aria-hidden />
          <span className="truncate">原书插图 · {figure.caption}</span>
          <span className="ml-auto shrink-0 text-ink-3/70">点开看大图</span>
        </figcaption>
      </figure>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[calc(100%-1.5rem)] max-w-[980px] overflow-hidden rounded-[18px] p-2">
          <DialogTitle className="sr-only">{figure.caption}</DialogTitle>
          {/* 扫描图本身够宽（≥700px），按 760px 显示再横向拖动：
              手机上一张密集流程图，缩到 318px 宽时图内小字看不清 */}
          <div className="max-h-[80vh] overflow-auto overscroll-contain">
            <img
              src={src}
              alt={`${figure.caption}：${alt}`}
              width={figure.w}
              height={figure.h}
              className="h-auto w-full"
              style={figure.w >= 700 ? { minWidth: 760 } : undefined}
            />
          </div>
          <p className="px-1 pt-1.5 text-[10.5px] font-semibold text-ink-3">
            左右拖动可看全图 · 图内小字已按原扫描分辨率显示
          </p>
        </DialogContent>
      </Dialog>
    </>
  );
}
