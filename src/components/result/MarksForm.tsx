import { Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DEFAULT_SUBJECTS, SUBJECTS_BY_LEVEL, studentInputSchema } from "@/lib/student-schema";
import { LEVELS, LEVEL_KEYS, type Level } from "@/lib/result-rules";

export type MarksFormValues = {
  name: string;
  rollNo: string;
  className: string;
  attendance: number;
  level: Level;
  subjects: { name: string; marks: number; maxMarks: number }[];
};

type Row = { name: string; marks: string; maxMarks: string };

type Props = {
  initial?: Partial<MarksFormValues>;
  showClassFields?: boolean;
  submitLabel: ReactNode;
  busy?: boolean;
  onSubmit: (values: MarksFormValues) => void;
  nameLabel?: string;
};

export function MarksForm({
  initial,
  showClassFields,
  submitLabel,
  busy,
  onSubmit,
  nameLabel = "Student name",
}: Props) {
  const [name, setName] = useState(initial?.name ?? "");
  const [rollNo, setRollNo] = useState(initial?.rollNo ?? "");
  const [className, setClassName] = useState(initial?.className ?? "");
  const [attendance, setAttendance] = useState(
    initial?.attendance != null ? String(initial.attendance) : "",
  );
  const [rows, setRows] = useState<Row[]>(
    (initial?.subjects?.length ? initial.subjects : DEFAULT_SUBJECTS).map((s) => ({
      name: s.name,
      marks: initial?.subjects?.length ? String(s.marks) : "",
      maxMarks: String(s.maxMarks),
    })),
  );
  const [level, setLevel] = useState<Level>(initial?.level ?? "school");
  function changeLevel(l: Level) {
    setLevel(l);
    if (rows.every((r) => r.marks === ""))
      setRows(
        (SUBJECTS_BY_LEVEL[l] ?? DEFAULT_SUBJECTS).map((x) => ({
          name: x.name,
          marks: "",
          maxMarks: String(x.maxMarks),
        })),
      );
  }
  const [error, setError] = useState<string | null>(null);

  function update(i: number, patch: Partial<Row>) {
    setRows((r) => r.map((row, idx) => (idx === i ? { ...row, ...patch } : row)));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const candidate = {
      name,
      level,
      attendance: attendance === "" ? NaN : Number(attendance),
      subjects: rows.map((r) => ({
        name: r.name,
        marks: r.marks === "" ? NaN : Number(r.marks),
        maxMarks: r.maxMarks === "" ? NaN : Number(r.maxMarks),
      })),
    };
    const parsed = studentInputSchema.safeParse(candidate);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const path = issue?.path ?? [];
      let msg = issue?.message ?? "Please check the form";
      if (path[0] === "attendance") msg = "Enter attendance between 0 and 100";
      if (path[0] === "subjects" && typeof path[1] === "number") {
        const subj = rows[path[1]]?.name || `Subject ${path[1] + 1}`;
        msg =
          path[2] === "name"
            ? "Every subject needs a name"
            : `${subj}: enter marks between 0 and the max marks`;
      }
      setError(msg);
      return;
    }
    setError(null);
    onSubmit({ ...parsed.data, rollNo: rollNo.trim(), className: className.trim() });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor="level">Study level</Label>
        <select
          id="level"
          value={level}
          onChange={(e) => changeLevel(e.target.value as Level)}
          className="h-10 w-full rounded-md border-2 border-input bg-card px-3 text-sm font-semibold"
        >
          {LEVEL_KEYS.map((k) => (
            <option key={k} value={k}>
              {LEVELS[k].label} — pass {LEVELS[k].passMark}%
            </option>
          ))}
        </select>
      </div>
      <div
        className={
          showClassFields
            ? "grid gap-4 sm:grid-cols-[2fr_1fr_1fr]"
            : "grid gap-4 sm:grid-cols-[2fr_1fr]"
        }
      >
        <div className="space-y-1.5">
          <Label htmlFor="name">{nameLabel}</Label>
          <Input
            id="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Priya Verma"
            maxLength={80}
          />
        </div>
        {showClassFields && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="roll">Roll no.</Label>
              <Input
                id="roll"
                value={rollNo}
                onChange={(e) => setRollNo(e.target.value)}
                placeholder="12"
                maxLength={20}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="class">Class</Label>
              <Input
                id="class"
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder="10-B"
                maxLength={20}
              />
            </div>
          </>
        )}
        <div
          className={showClassFields ? "space-y-1.5 sm:col-span-3 sm:max-w-[200px]" : "space-y-1.5"}
        >
          <Label htmlFor="attendance">Attendance %</Label>
          <Input
            id="attendance"
            type="number"
            inputMode="decimal"
            min={0}
            max={100}
            value={attendance}
            onChange={(e) => setAttendance(e.target.value)}
            placeholder="85"
          />
        </div>
      </div>

      <div>
        <div className="mb-2 grid grid-cols-[1fr_80px_80px_36px] gap-2 text-xs font-bold uppercase tracking-widest text-muted-foreground">
          <span>Subject</span>
          <span>Marks</span>
          <span>Out of</span>
          <span />
        </div>
        <div className="space-y-2">
          {rows.map((row, i) => (
            <div key={i} className="grid grid-cols-[1fr_80px_80px_36px] gap-2">
              <Input
                aria-label={`Subject ${i + 1} name`}
                value={row.name}
                onChange={(e) => update(i, { name: e.target.value })}
                maxLength={40}
              />
              <Input
                aria-label={`${row.name || `Subject ${i + 1}`} marks`}
                type="number"
                inputMode="decimal"
                min={0}
                value={row.marks}
                onChange={(e) => update(i, { marks: e.target.value })}
                placeholder="0"
                className="font-mono"
              />
              <Input
                aria-label={`${row.name || `Subject ${i + 1}`} max marks`}
                type="number"
                inputMode="decimal"
                min={1}
                value={row.maxMarks}
                onChange={(e) => update(i, { maxMarks: e.target.value })}
                className="font-mono"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={rows.length <= 1}
                onClick={() => setRows((r) => r.filter((_, idx) => idx !== i))}
                aria-label={`Remove ${row.name || "subject"}`}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
        </div>
        {rows.length < 12 && (
          <Button
            type="button"
            variant="link"
            size="sm"
            className="mt-2 px-0"
            onClick={() => setRows((r) => [...r, { name: "", marks: "", maxMarks: "100" }])}
          >
            <Plus /> Add subject
          </Button>
        )}
      </div>

      {error && (
        <p className="rounded-md border-2 border-fail bg-fail-soft px-3 py-2 text-sm font-semibold">
          {error}
        </p>
      )}

      <Button type="submit" variant="highlight" size="lg" className="w-full" disabled={busy}>
        {submitLabel}
      </Button>
    </form>
  );
}
