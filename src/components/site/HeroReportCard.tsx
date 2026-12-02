import { Sparkles } from "lucide-react";

const ROWS = [
  { name: "Mathematics", pct: 78 },
  { name: "Science", pct: 64 },
  { name: "English", pct: 88 },
  { name: "Social Science", pct: 41 },
];

export function HeroReportCard() {
  return (
    <div className="relative mx-auto w-full max-w-md">
      <div
        className="absolute -right-3 -top-3 h-full w-full rounded-2xl border-2 border-ink bg-highlight"
        aria-hidden
      />
      <div className="relative animate-float card-ink rounded-2xl p-6 shadow-ink-lg">
        <div className="absolute inset-x-6 h-0.5 animate-scan bg-highlight" aria-hidden />
        <div className="flex items-start justify-between border-b-2 border-dashed border-border pb-4">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-muted-foreground">
              Report card · Term 1
            </p>
            <p className="mt-1 font-display text-2xl font-semibold">Aarav Sharma</p>
            <p className="font-mono text-xs text-muted-foreground">
              Class 10-B · Roll 07 · Attendance 86%
            </p>
          </div>
          <span className="stamp animate-stamp text-xl text-pass [animation-delay:600ms]">
            Pass
          </span>
        </div>
        <ul className="mt-4 space-y-3">
          {ROWS.map((r) => (
            <li key={r.name}>
              <div className="mb-1 flex justify-between text-sm">
                <span className="font-semibold">{r.name}</span>
                <span className="font-mono text-xs">{r.pct}%</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full border-2 border-ink bg-card">
                <div
                  className={r.pct < 50 ? "h-full bg-warn" : "h-full bg-pass"}
                  style={{ width: `${r.pct}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-5 rounded-lg border-2 border-ink bg-secondary p-3 text-sm">
          <p className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest">
            <Sparkles className="h-3.5 w-3.5" /> AI says
          </p>
          Social Science is close to the line. 20 minutes of map practice daily can lift it above
          55%.
        </div>
      </div>
    </div>
  );
}
