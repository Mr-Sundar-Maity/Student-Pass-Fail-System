import { Sparkles, Target, ThumbsUp, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { StudentInsights } from "@/lib/ai-types";

const OUTLOOK = {
  likely_pass: { label: "Next exam: likely pass", variant: "pass" },
  borderline: { label: "Next exam: borderline", variant: "warn" },
  at_risk: { label: "Next exam: at risk", variant: "fail" },
} as const;

export function InsightsPanel({ insights }: { insights: StudentInsights }) {
  const outlook = OUTLOOK[insights.next_exam_outlook];
  return (
    <div className="space-y-5 animate-rise">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="highlight">
          <Sparkles className="h-3 w-3" /> AI analysis
        </Badge>
        <Badge variant={outlook.variant}>{outlook.label}</Badge>
      </div>
      <p className="text-[15px] leading-relaxed">{insights.summary}</p>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-lg border-2 border-pass bg-pass-soft p-4">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest">
            <ThumbsUp className="h-3.5 w-3.5" /> Strengths
          </p>
          <ul className="list-disc space-y-1 pl-4 text-sm">
            {insights.strengths.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border-2 border-fail bg-fail-soft p-4">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest">
            <TriangleAlert className="h-3.5 w-3.5" /> Needs work
          </p>
          <ul className="list-disc space-y-1 pl-4 text-sm">
            {insights.weak_areas.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      </div>

      <div>
        <p className="mb-3 flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-muted-foreground">
          <Target className="h-3.5 w-3.5" /> Study plan
        </p>
        <ol className="space-y-2.5">
          {insights.study_plan.map((step, i) => (
            <li key={step.title} className="flex gap-3">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border-2 border-ink bg-highlight font-mono text-xs font-bold">
                {i + 1}
              </span>
              <div>
                <p className="font-semibold leading-tight">{step.title}</p>
                <p className="text-sm text-muted-foreground">{step.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      <p className="border-l-4 border-highlight pl-3 font-display text-lg italic">
        “{insights.motivation}”
      </p>
    </div>
  );
}
