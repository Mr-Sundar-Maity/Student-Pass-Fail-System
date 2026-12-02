import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Sparkles, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { PageShell } from "@/components/site/PageShell";
import { MarksForm, type MarksFormValues } from "@/components/result/MarksForm";
import { InsightsPanel } from "@/components/result/InsightsPanel";
import { AnalyzingState } from "@/components/result/AnalyzingState";
import { ClassProgressChart, ProgressPanel, type TestRow } from "@/components/result/ProgressPanel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { analyzeClass, analyzeSavedStudent } from "@/lib/analysis.functions";
import { evaluateStudent, LEVELS } from "@/lib/result-rules";
import { overallPercent, type Score } from "@/lib/progress";
import { parseSubjects } from "@/lib/student-schema";
import type { StudentInsights } from "@/lib/ai-types";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({
    meta: [
      { title: "Teacher Dashboard — Student Pass-Fail System" },
      { name: "description", content: "Your saved class, pass rate and AI class report." },
      { property: "og:title", content: "Teacher Dashboard — Student Pass-Fail System" },
      { property: "og:description", content: "Your saved class, pass rate and AI class report." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Dashboard,
});

function Dashboard() {
  const qc = useQueryClient();
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const runStudent = useServerFn(analyzeSavedStudent);
  const runClass = useServerFn(analyzeClass);

  const students = useQuery({
    queryKey: ["students"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("students")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data.map((s) => {
        const subjects = parseSubjects(s.subjects);
        const evaluation = evaluateStudent({
          name: s.name,
          attendance: Number(s.attendance),
          subjects,
          level: s.level,
        });
        const saved = (s.last_analysis as { insights?: StudentInsights } | null)?.insights ?? null;
        return { ...s, evaluation, saved };
      });
    },
  });

  const scores = useQuery({
    queryKey: ["student-scores"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("student_scores")
        .select("id, student_id, label, subjects, created_at")
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data;
    },
  });

  // Group the saved tests by student so each card can show its own progress line.
  const scoresByStudent = new Map<string, TestRow[]>();
  for (const row of scores.data ?? []) {
    const tests = scoresByStudent.get(row.student_id) ?? [];
    tests.push({
      id: row.id,
      label: row.label,
      subjects: parseSubjects(row.subjects),
      created_at: row.created_at,
    });
    scoresByStudent.set(row.student_id, tests);
  }

  const add = useMutation({
    mutationFn: async (v: MarksFormValues) => {
      const { error } = await supabase.from("students").insert({
        name: v.name,
        roll_no: v.rollNo,
        class_name: v.className,
        attendance: v.attendance,
        subjects: v.subjects,
        level: v.level,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setAdding(false);
      toast.success("Student saved");
      qc.invalidateQueries({ queryKey: ["students"] });
    },
    onError: () => toast.error("Couldn't save this student"),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("students").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["students"] }),
  });

  const addTest = useMutation({
    mutationFn: async (v: { studentId: string; label: string; subjects: Score[] }) => {
      const { error } = await supabase
        .from("student_scores")
        .insert({ student_id: v.studentId, label: v.label, subjects: v.subjects });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Test marks saved");
      qc.invalidateQueries({ queryKey: ["student-scores"] });
    },
    onError: () => toast.error("Couldn't save these marks"),
  });

  const analyzeOne = useMutation({
    mutationFn: (id: string) => runStudent({ data: { id } }),
    onSuccess: (r) => {
      if (!r.ai.ok) toast.error(r.ai.error);
      qc.invalidateQueries({ queryKey: ["students"] });
    },
    onError: () => toast.error("AI analysis failed"),
  });

  const classReport = useMutation({ mutationFn: () => runClass() });

  const list = students.data ?? [];
  const passed = list.filter((s) => s.evaluation.status === "pass").length;
  const avg = list.length
    ? Math.round(list.reduce((a, s) => a + s.evaluation.percent, 0) / list.length)
    : 0;

  const classProgress = list.flatMap((s) => {
    const tests = scoresByStudent.get(s.id) ?? [];
    if (tests.length < 2) return [];
    const previous = tests[tests.length - 2]!;
    const recent = tests[tests.length - 1]!;
    return [
      {
        name: s.name,
        previous: overallPercent(previous.subjects),
        recent: overallPercent(recent.subjects),
      },
    ];
  });

  return (
    <PageShell>
      <section className="mx-auto max-w-6xl space-y-8 px-4 pt-12 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.25em] text-muted-foreground">
              Teacher dashboard
            </p>
            <h1 className="mt-2 text-4xl font-semibold">
              Your <span className="marker">class</span>
            </h1>
          </div>
          <div className="flex gap-2">
            <Button
              variant="paper"
              onClick={() => classReport.mutate()}
              disabled={classReport.isPending || list.length === 0}
            >
              <Sparkles /> AI class report
            </Button>
            <Button variant="highlight" onClick={() => setAdding((a) => !a)}>
              <Plus /> Add student
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[
            ["Students", list.length],
            ["Passed", passed],
            ["Failed", list.length - passed],
            ["Average", `${avg}%`],
          ].map(([k, v]) => (
            <div key={k} className="card-ink p-5">
              <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                {k}
              </p>
              <p className="font-mono text-3xl font-extrabold">{v}</p>
            </div>
          ))}
        </div>

        {classProgress.length > 0 && <ClassProgressChart rows={classProgress} />}

        {adding && (
          <div className="card-ink p-6">
            <h2 className="mb-4 text-xl font-semibold">New student</h2>
            <MarksForm
              showClassFields
              submitLabel={add.isPending ? "Saving…" : "Save student"}
              busy={add.isPending}
              onSubmit={(v) => add.mutate(v)}
            />
          </div>
        )}

        {(classReport.isPending || classReport.data) && (
          <div className="card-ink p-6">
            <h2 className="mb-4 text-xl font-semibold">AI class report</h2>
            {classReport.isPending && <AnalyzingState label="AI is reviewing your class…" />}
            {classReport.data && !classReport.data.ok && (
              <p className="text-sm">{classReport.data.error}</p>
            )}
            {classReport.data?.ok && (
              <div className="space-y-4">
                <p>{classReport.data.data.overview}</p>
                <ul className="space-y-2">
                  {classReport.data.data.at_risk.map((r) => (
                    <li
                      key={r.name}
                      className="rounded-lg border-2 border-fail bg-fail-soft p-3 text-sm"
                    >
                      <b>{r.name}</b> — {r.reason}
                      <br />→ {r.action}
                    </li>
                  ))}
                </ul>
                <ul className="list-disc pl-5 text-sm">
                  {classReport.data.data.class_actions.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="space-y-3">
          {students.isLoading && <AnalyzingState label="Loading your class…" />}
          {!students.isLoading && list.length === 0 && (
            <p className="text-muted-foreground">No students yet. Click “Add student” to start.</p>
          )}
          {list.map((s) => (
            <div key={s.id} className="card-ink p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  className="text-left"
                  onClick={() => setOpenId(openId === s.id ? null : s.id)}
                >
                  <p className="font-semibold">{s.name}</p>
                  <p className="font-mono text-xs text-muted-foreground">
                    {LEVELS[s.evaluation.level].short} · {s.class_name} · Roll {s.roll_no || "—"} ·{" "}
                    {s.evaluation.percent}% · Att. {s.attendance}%
                  </p>
                </button>
                <div className="flex items-center gap-2">
                  <Badge variant={s.evaluation.status === "pass" ? "pass" : "fail"}>
                    {s.evaluation.status === "pass" ? "Pass" : "Fail"}
                  </Badge>
                  <Button
                    size="sm"
                    variant="paper"
                    disabled={analyzeOne.isPending}
                    onClick={() => {
                      setOpenId(s.id);
                      analyzeOne.mutate(s.id);
                    }}
                  >
                    <Sparkles /> Analyse
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`Delete ${s.name}`}
                    onClick={() => remove.mutate(s.id)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>
              {openId === s.id && (
                <div className="mt-4 space-y-6 border-t-2 border-dashed border-border pt-4">
                  <div>
                    {analyzeOne.isPending && analyzeOne.variables === s.id ? (
                      <AnalyzingState />
                    ) : s.saved ? (
                      <InsightsPanel insights={s.saved} />
                    ) : (
                      <p className="text-sm text-muted-foreground">
                        Click “Analyse” for an AI study plan.
                      </p>
                    )}
                  </div>
                  <ProgressPanel
                    tests={scoresByStudent.get(s.id) ?? []}
                    current={s.evaluation.subjects}
                    busy={addTest.isPending}
                    onAddTest={(label, subjects) =>
                      addTest.mutate({ studentId: s.id, label, subjects })
                    }
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      </section>
    </PageShell>
  );
}
