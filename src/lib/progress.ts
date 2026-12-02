export type Score = { name: string; marks: number; maxMarks: number };

/** Overall percentage across all subjects (total marks / total max), rounded. */
export function overallPercent(subjects: Score[]): number {
  const max = subjects.reduce((a, s) => a + s.maxMarks, 0);
  if (!max) return 0;
  return Math.round((subjects.reduce((a, s) => a + s.marks, 0) / max) * 100);
}

/** Compare the previous test with the most recent one, overall and per subject. */
export function compareTests(previous: Score[], recent: Score[]) {
  const pct = (s: Score) => (s.maxMarks ? Math.round((s.marks / s.maxMarks) * 100) : 0);
  const names = Array.from(new Set([...previous.map((s) => s.name), ...recent.map((s) => s.name)]));
  const subjects = names.map((name) => {
    const p = previous.find((s) => s.name === name);
    const r = recent.find((s) => s.name === name);
    const prev = p ? pct(p) : null;
    const now = r ? pct(r) : null;
    return {
      name,
      previous: prev,
      recent: now,
      change: prev !== null && now !== null ? now - prev : null,
    };
  });
  const before = overallPercent(previous);
  const after = overallPercent(recent);
  const change = after - before;
  const trend: "improved" | "declined" | "same" =
    change > 0 ? "improved" : change < 0 ? "declined" : "same";
  return { before, after, change, trend, subjects };
}
