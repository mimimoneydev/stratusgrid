import React, { type ReactNode } from "react";
import { cn } from "@/lib/analytics";

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).filter((p) => p.length > 0);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={`${keyPrefix}-b-${i}`} className="font-semibold text-slate-50">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code key={`${keyPrefix}-c-${i}`} className="rounded bg-white/[0.06] px-1 py-0.5 font-mono text-[0.92em] text-cyan-soft">
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={`${keyPrefix}-t-${i}`}>{part}</React.Fragment>;
  });
}

export function MarkdownBrief({ text, className, dense = false }: { text: string; className?: string; dense?: boolean }) {
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  return (
    <div className={cn("space-y-1.5 text-[12.5px] leading-relaxed text-slate-300", dense && "space-y-1 text-[12px]", className)}>
      {lines.map((line, i) => {
        if (line.startsWith("*") && line.endsWith("*") && !line.startsWith("**") && line.length > 2) {
          return (
            <div key={i} className="pt-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
              {line.slice(1, -1)}
            </div>
          );
        }
        if (line.startsWith("- ") || line.startsWith("• ")) {
          return (
            <div key={i} className="flex gap-2">
              <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-cyan/80" />
              <p className="min-w-0 flex-1 text-pretty">{renderInline(line.slice(2), `l${i}`)}</p>
            </div>
          );
        }
        const isHeadline = line.startsWith("**") && line.endsWith("**") && line.indexOf("**", 2) === line.length - 2;
        return (
          <p key={i} className={cn("text-pretty", isHeadline && "text-[13.5px] font-semibold leading-snug text-white")}>
            {renderInline(line, `l${i}`)}
          </p>
        );
      })}
    </div>
  );
}
