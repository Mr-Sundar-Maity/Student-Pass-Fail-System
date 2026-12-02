/**
 * Pass/fail rules. Pure functions shared by the browser, server and tests.
 * A student passes only when every subject reaches PASS_MARK_PERCENT and
 * attendance reaches MIN_ATTENDANCE_PERCENT.
 */
export const PASS_MARK_PERCENT = 33;
export const MIN_ATTENDANCE_PERCENT = 75;

export type Level = "school" | "senior" | "college" | "engineering" | "postgrad";

/** Pass rules per study level (Indian norms). */
export const LEVELS: Record<
  Level,
  { label: string; short: string; passMark: number; minAttendance: number }
> = {
  school: { label: "School (Class 1–10)", short: "School", passMark: 33, minAttendance: 75 },
  senior: { label: "Class 11–12", short: "Class 11–12", passMark: 33, minAttendance: 75 },
  college: {
    label: "College (BA / BSc / BCom / BCA)",
    short: "College",
    passMark: 35,
    minAttendance: 75,
  },
  engineering: {
    label: "Engineering (BTech / BE / Diploma)",
    short: "Engineering",
    passMark: 40,
    minAttendance: 75,
  },
  postgrad: {
    label: "Postgraduate (MTech / MBA / MSc)",
    short: "Postgrad",
    passMark: 50,
    minAttendance: 75,
  },
};
export const LEVEL_KEYS = Object.keys(LEVELS) as Level[];
export function rulesFor(level?: string | null) {
  return LEVELS[(level && level in LEVELS ? level : "school") as Level];
}

export type SubjectScore = { name: string; marks: number; maxMarks: number };
export type StudentInput = {
  name: string;
  attendance: number;
  subjects: SubjectScore[];
  level?: Level | string | null;
};

export type SubjectResult = SubjectScore & { percent: number; passed: boolean; grade: string };
export type RiskLevel = "low" | "medium" | "high";

export type Evaluation = {
  status: "pass" | "fail";
  percent: number;
  grade: string;
  subjects: SubjectResult[];
  failedSubjects: string[];
  attendanceOk: boolean;
  reasons: string[];
  riskScore: number;
  riskLevel: RiskLevel;
  level: Level;
  passMark: number;
  minAttendance: number;
};

const clamp = (n: number, min = 0, max = 100) => Math.min(max, Math.max(min, n));
const round1 = (n: number) => Math.round(n * 10) / 10;

export function percentOf(marks: number, maxMarks: number): number {
  if (!Number.isFinite(marks) || !Number.isFinite(maxMarks) || maxMarks <= 0) return 0;
  return round1(clamp((marks / maxMarks) * 100));
}

export function gradeFor(percent: number, passMark = PASS_MARK_PERCENT): string {
  if (percent >= 91) return "A1";
  if (percent >= 81) return "A2";
  if (percent >= 71) return "B1";
  if (percent >= 61) return "B2";
  if (percent >= 51) return "C1";
  if (percent >= 41) return "C2";
  if (percent >= passMark) return "D";
  return "E";
}

export function riskLevelFor(score: number): RiskLevel {
  if (score < 30) return "low";
  if (score < 60) return "medium";
  return "high";
}

export function evaluateStudent(input: StudentInput): Evaluation {
  const level: Level = input.level && input.level in LEVELS ? (input.level as Level) : "school";
  const PASS = LEVELS[level].passMark;
  const MIN_ATT = LEVELS[level].minAttendance;
  const subjects: SubjectResult[] = input.subjects.map((s) => {
    const percent = percentOf(s.marks, s.maxMarks);
    return { ...s, percent, passed: percent >= PASS, grade: gradeFor(percent, PASS) };
  });

  const totalMarks = input.subjects.reduce((sum, s) => sum + s.marks, 0);
  const totalMax = input.subjects.reduce((sum, s) => sum + s.maxMarks, 0);
  const percent = percentOf(totalMarks, totalMax);
  const failedSubjects = subjects.filter((s) => !s.passed).map((s) => s.name);
  const attendanceOk = input.attendance >= MIN_ATT;

  const reasons: string[] = [];
  if (subjects.length === 0) reasons.push("No subjects entered");
  for (const name of failedSubjects) reasons.push(`Below ${PASS}% in ${name}`);
  if (!attendanceOk) reasons.push(`Attendance below ${MIN_ATT}%`);

  const status: Evaluation["status"] = reasons.length === 0 ? "pass" : "fail";

  const weakest = subjects.length ? Math.min(...subjects.map((s) => s.percent)) : 0;
  const rawRisk =
    Math.max(0, PASS + 27 - weakest) * 1.5 +
    Math.max(0, MIN_ATT + 10 - input.attendance) * 1.2 +
    failedSubjects.length * 15 +
    Math.max(0, PASS + 22 - percent) * 0.5;
  const riskScore = Math.round(clamp(status === "fail" ? Math.max(rawRisk, 60) : rawRisk));

  return {
    status,
    percent,
    grade: status === "fail" ? "E" : gradeFor(percent, PASS),
    subjects,
    failedSubjects,
    attendanceOk,
    reasons,
    riskScore,
    riskLevel: riskLevelFor(riskScore),
    level,
    passMark: PASS,
    minAttendance: MIN_ATT,
  };
}
