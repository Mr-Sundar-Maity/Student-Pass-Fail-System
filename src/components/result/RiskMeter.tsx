import type { RiskLevel } from "@/lib/result-rules";
import { cn } from "@/lib/utils";

const LABEL: Record<RiskLevel, string> = {
  low: "Low risk",
  medium: "Medium risk",
  high: "High risk",
};

export function RiskMeter({ score, level }: { score: number; level: RiskLevel }) {
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs font-bold uppercase tracking-widest text-muted-foreground">
        <span>Fail risk</span>
        <span className="font-mono">{score}/100</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full border-2 border-ink bg-card">
        <div
          className={cn(
            "h-full transition-all duration-700",
            level === "low" && "bg-pass",
            level === "medium" && "bg-warn",
            level === "high" && "bg-fail",
          )}
          style={{ width: `${Math.max(4, score)}%` }}
        />
      </div>
      <p className="mt-1 text-xs font-semibold">{LABEL[level]}</p>
    </div>
  );
}
