import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Minus, Plus, TrendingDown, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { compareTests, overallPercent, type Score } from "@/lib/progress";

export type TestRow = { id: string; label: string; subjects: Score[]; created_at: string };

const axis = { stroke: "var(--muted-foreground)", fontSize: 12 };

export function ProgressPanel({
  tests,
  current,
  busy,
  onAddTest,
}: {
  tests: TestRow[];
  current: Score[];
  busy: boolean;
  onAddTest: (label: string, subjects: Score[]) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState(`Test ${tests.length + 1}`);
  const [marks, setMarks] = useState<Score[]>(current.map((s) => ({ ...s })));

  const prev = tests.length >= 2 ? tests[tests.length - 2] : undefined;
  const last = tests[tests.length - 1];
  const cmp = prev && last ? compareTests(prev.subjects, last.subjects) : null;
  const line = tests.map((t) => ({ name: t.label, percent: overallPercent(t.subjects) }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">
          Progress <span className="marker">report</span>
        </h3>
        <Button
          size="sm"
          variant="paper"
          onClick={() => {
            setAdding((a) => !a);
            setLabel(`Test ${tests.length + 1}`);
            setMarks(current.map((s) => ({ ...s })));
          }}
        >
          <Plus /> Add new test marks
        </Button>
      </div>

      {adding && (
        <form
          className="space-y-3 rounded-lg border-2 border-dashed border-ink p-3"
          onSubmit={(e) => {
            e.preventDefault();
            onAddTest(label.trim() || `Test ${tests.length + 1}`, marks);
            setAdding(false);
          }}
        >
          <Input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Test name (e.g. Mid-term)"
            aria-label="Test name"
          />
          <div className="grid gap-2 sm:grid-cols-2">
            {marks.map((s, i) => (
              <label key={s.name} className="flex items-center gap-2 text-sm">
                <span className="flex-1 truncate">{s.name}</span>
                <Input
                  type="number"
                  min={0}
                  max={s.maxMarks}
                  className="w-20"
                  value={s.marks}
                  onChange={(e) =>
                    setMarks((m) =>
                      m.map((x, j) =>
                        j === i
                          ? {
                              ...x,
                              marks: Math.min(x.maxMarks, Math.max(0, Number(e.target.value))),
                            }
                          : x,
                      ),
                    )
                  }
                />
                <span className="font-mono text-xs text-muted-foreground">/ {s.maxMarks}</span>
              </label>
            ))}
          </div>
          <Button type="submit" size="sm" variant="highlight" disabled={busy}>
            {busy ? "Saving…" : "Save test"}
          </Button>
        </form>
      )}

      {!cmp ? (
        <p className="text-sm text-muted-foreground">
          Comparison ke liye kam se kam 2 tests chahiye. “Add new test marks” se naya test jodiye.
        </p>
      ) : (
        <>
          <div
            className={`flex items-center gap-3 rounded-lg border-2 p-3 ${cmp.trend === "improved" ? "border-pass bg-pass-soft" : cmp.trend === "declined" ? "border-fail bg-fail-soft" : "border-border bg-muted"}`}
          >
            {cmp.trend === "improved" ? (
              <TrendingUp className="text-pass" />
            ) : cmp.trend === "declined" ? (
              <TrendingDown className="text-fail" />
            ) : (
              <Minus />
            )}
            <p className="text-sm">
              <b>{prev!.label}</b>: {cmp.before}% → <b>{last!.label}</b>: {cmp.after}% —{" "}
              <b>
                {cmp.trend === "improved"
                  ? `${cmp.change}% improvement`
                  : cmp.trend === "declined"
                    ? `${Math.abs(cmp.change)}% decline`
                    : "no change"}
              </b>
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border-2 border-ink bg-card p-3">
              <p className="mb-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">
                Previous vs recent (subject-wise %)
              </p>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={cmp.subjects}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="name"
                    tick={axis}
                    interval={0}
                    tickFormatter={(v: string) => v.slice(0, 8)}
                  />
                  <YAxis domain={[0, 100]} tick={axis} />
                  <Tooltip />
                  <Legend />
                  <Bar
                    dataKey="previous"
                    name={prev!.label}
                    fill="var(--muted-foreground)"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="recent"
                    name={last!.label}
                    fill="var(--chart-4)"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="rounded-lg border-2 border-ink bg-card p-3">
              <p className="mb-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">
                Overall % over all tests
              </p>
              <ResponsiveContainer width="100%" height={220}>
                <LineChart data={line}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis dataKey="name" tick={axis} />
                  <YAxis domain={[0, 100]} tick={axis} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="percent"
                    name="Overall %"
                    stroke="var(--pass)"
                    strokeWidth={3}
                    dot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <ul className="flex flex-wrap gap-2 text-xs">
            {cmp.subjects
              .filter((s) => s.change !== null)
              .map((s) => (
                <li
                  key={s.name}
                  className={`rounded-full border-2 px-2 py-1 font-mono ${s.change! > 0 ? "border-pass" : s.change! < 0 ? "border-fail" : "border-border"}`}
                >
                  {s.name}: {s.change! > 0 ? "+" : ""}
                  {s.change}%
                </li>
              ))}
          </ul>
        </>
      )}
    </div>
  );
}

export function ClassProgressChart({
  rows,
}: {
  rows: { name: string; previous: number; recent: number }[];
}) {
  if (rows.length === 0) return null;
  return (
    <div className="card-ink p-6">
      <h2 className="mb-1 text-xl font-semibold">
        Class <span className="marker">progress</span>
      </h2>
      <p className="mb-4 text-sm text-muted-foreground">
        Har student ka previous test vs recent test (overall %).
      </p>
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={rows}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis dataKey="name" tick={axis} interval={0} />
          <YAxis domain={[0, 100]} tick={axis} />
          <Tooltip />
          <Legend />
          <Bar
            dataKey="previous"
            name="Previous"
            fill="var(--muted-foreground)"
            radius={[4, 4, 0, 0]}
          />
          <Bar dataKey="recent" name="Recent" fill="var(--chart-4)" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
