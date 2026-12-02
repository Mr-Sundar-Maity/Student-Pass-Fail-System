import { PASS_MARK_PERCENT, type SubjectResult } from "@/lib/result-rules";
import { cn } from "@/lib/utils";

export function SubjectBars({
  subjects,
  passMark = PASS_MARK_PERCENT,
}: {
  subjects: SubjectResult[];
  passMark?: number;
}) {
  return (
    <ul className="space-y-3">
      {subjects.map((s, i) => (
        <li
          key={`${s.name}-${i}`}
          className="animate-rise"
          style={{ animationDelay: `${i * 60}ms` }}
        >
          <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
            <span className="font-semibold">{s.name}</span>
            <span className="font-mono text-xs text-muted-foreground">
              {s.marks}/{s.maxMarks} ·{" "}
              <b className={s.passed ? "text-foreground" : "text-fail"}>{s.percent}%</b> · {s.grade}
            </span>
          </div>
          <div className="relative h-3 overflow-hidden rounded-full border-2 border-ink bg-card">
            <div
              className={cn(
                "h-full rounded-full transition-all duration-700",
                s.passed ? "bg-pass" : "bg-fail",
              )}
              style={{ width: `${s.percent}%` }}
            />
            <div
              className="absolute inset-y-0 w-0.5 bg-ink"
              style={{ left: `${passMark}%` }}
              title={`Pass mark ${passMark}%`}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
