import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { FileText, RotateCcw, Sparkles } from "lucide-react";
import { useState } from "react";
import { PageShell } from "@/components/site/PageShell";
import { MarksForm } from "@/components/result/MarksForm";
import { ResultStamp } from "@/components/result/ResultStamp";
import { SubjectBars } from "@/components/result/SubjectBars";
import { RiskMeter } from "@/components/result/RiskMeter";
import { InsightsPanel } from "@/components/result/InsightsPanel";
import { AnalyzingState } from "@/components/result/AnalyzingState";
import { Button } from "@/components/ui/button";
import { analyzeStudent } from "@/lib/analysis.functions";
import { evaluateStudent, LEVELS, type Evaluation } from "@/lib/result-rules";

export const Route = createFileRoute("/check")({
  head: () => ({
    meta: [
      { title: "Check My Result — Student Pass-Fail System" },
      {
        name: "description",
        content:
          "Enter your marks and attendance to see pass or fail instantly with an AI study plan.",
      },
      { property: "og:title", content: "Check My Result — Student Pass-Fail System" },
      {
        property: "og:description",
        content: "Instant pass/fail result with an AI study plan for your weak subjects.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: CheckPage,
});

function CheckPage() {
  const analyze = useServerFn(analyzeStudent);
  const [studentName, setStudentName] = useState("");
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);
  const [formKey, setFormKey] = useState(0);

  const mutation = useMutation({
    mutationFn: (values: Parameters<typeof evaluateStudent>[0]) => analyze({ data: values }),
  });

  return (
    <PageShell>
      <section className="mx-auto max-w-6xl px-4 pt-12 sm:px-6">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-muted-foreground">
          For students
        </p>
        <h1 className="mt-2 text-4xl font-semibold sm:text-5xl">
          Check your <span className="marker">result</span>
        </h1>
        <p className="mt-3 max-w-xl text-muted-foreground">
          Enter your marks below. You'll see pass or fail instantly, then the AI writes your study
          plan.
        </p>

        <div className="mt-10 grid gap-8 lg:grid-cols-[1fr_1.1fr]">
          <div className="card-ink p-6">
            <h2 className="mb-5 flex items-center gap-2 text-xl font-semibold">
              <FileText className="h-5 w-5" /> Your marks
            </h2>
            <MarksForm
              key={formKey}
              nameLabel="Your name"
              submitLabel={
                <>
                  <Sparkles /> {mutation.isPending ? "Analysing…" : "Check result"}
                </>
              }
              busy={mutation.isPending}
              onSubmit={(v) => {
                const input = {
                  name: v.name,
                  attendance: v.attendance,
                  subjects: v.subjects,
                  level: v.level,
                };
                setStudentName(v.name);
                setEvaluation(evaluateStudent(input));
                mutation.mutate(input);
              }}
            />
          </div>

          <div className="card-ink ruled min-h-[420px] p-6">
            {!evaluation ? (
              <div className="grid h-full place-items-center text-center">
                <div>
                  <span className="stamp text-3xl text-muted-foreground/40">Result</span>
                  <p className="mt-6 max-w-xs text-sm text-muted-foreground">
                    Your result card will appear here once you enter your marks.
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-muted-foreground">
                      Result card
                    </p>
                    <p className="font-display text-2xl font-semibold">{studentName}</p>
                    <p className="font-mono text-sm">
                      {evaluation.percent}% · Grade {evaluation.grade} ·{" "}
                      {LEVELS[evaluation.level].short}
                    </p>
                  </div>
                  <ResultStamp status={evaluation.status} />
                </div>
                {evaluation.reasons.length > 0 && (
                  <ul className="rounded-lg border-2 border-fail bg-fail-soft p-3 text-sm font-semibold">
                    {evaluation.reasons.map((r) => (
                      <li key={r}>• {r}</li>
                    ))}
                  </ul>
                )}
                <SubjectBars subjects={evaluation.subjects} passMark={evaluation.passMark} />
                <RiskMeter score={evaluation.riskScore} level={evaluation.riskLevel} />
                <div className="border-t-2 border-dashed border-border pt-6">
                  {mutation.isPending && <AnalyzingState />}
                  {mutation.isError && (
                    <p className="rounded-md border-2 border-fail bg-fail-soft p-3 text-sm">
                      Couldn't reach the AI. Please try again.
                    </p>
                  )}
                  {mutation.data && !mutation.data.ai.ok && (
                    <p className="rounded-md border-2 border-fail bg-fail-soft p-3 text-sm">
                      {mutation.data.ai.error}
                    </p>
                  )}
                  {mutation.data?.ai.ok && <InsightsPanel insights={mutation.data.ai.data} />}
                </div>
                <Button
                  variant="paper"
                  size="sm"
                  onClick={() => {
                    setEvaluation(null);
                    mutation.reset();
                    setFormKey((k) => k + 1);
                  }}
                >
                  <RotateCcw /> Check another
                </Button>
              </div>
            )}
          </div>
        </div>
      </section>
    </PageShell>
  );
}
