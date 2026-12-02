import type { Evaluation, StudentInput } from "./result-rules";
import { LEVELS, LEVEL_KEYS } from "./result-rules";
import type { ClassInsights, StudentInsights } from "./ai-types";
import { generateAiText } from "./gemini.server";

type AiResult<T> = { ok: true; data: T } | { ok: false; error: string };

function friendlyError(error: unknown): string {
  if (error instanceof Error) {
    console.error("AI analysis failed", error);
    if (error.message === "GEMINI_API_KEY not set") {
      return "AI isn't configured for this deployment. Add GEMINI_API_KEY in Vercel Project Settings → Environment Variables, then redeploy.";
    }
  }
  console.error("AI analysis failed", error);
  return "The AI couldn't finish this analysis. Please try again.";
}

async function jsonCall<T>(
  instructions: string,
  input: string,
  name: string,
  schema: Record<string, unknown>,
): Promise<AiResult<T>> {
  try {
    const text = await generateAiText(
      [
        { role: "system", content: instructions },
        {
          role: "user",
          content: `${input}\n\nRespond with valid JSON matching the schema: ${JSON.stringify(schema)}`,
        },
      ],
      { json: true },
    );
    if (!text) return { ok: false, error: "The AI returned an empty answer. Please try again." };
    // Try to extract JSON from the response (Gemini may wrap it in markdown code blocks)
    const cleaned = text
      .replace(/```json\n?/g, "")
      .replace(/```\n?/g, "")
      .trim();
    return { ok: true, data: JSON.parse(cleaned) as T };
  } catch (error) {
    return { ok: false, error: friendlyError(error) };
  }
}

const RULES = `Pass rules by level: ${LEVEL_KEYS.map((k) => `${LEVELS[k].label}: every subject >= ${LEVELS[k].passMark}%, attendance >= ${LEVELS[k].minAttendance}%`).join("; ")}. The pass/fail verdict is already decided by these rules; never contradict it.`;

const studentSchema = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "next_exam_outlook", "strengths", "weak_areas", "study_plan", "motivation"],
  properties: {
    summary: {
      type: "string",
      description: "2-3 sentence plain-language explanation of the result.",
    },
    next_exam_outlook: { type: "string", enum: ["likely_pass", "borderline", "at_risk"] },
    strengths: { type: "array", items: { type: "string" }, maxItems: 4 },
    weak_areas: { type: "array", items: { type: "string" }, maxItems: 4 },
    study_plan: {
      type: "array",
      maxItems: 5,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "detail"],
        properties: { title: { type: "string" }, detail: { type: "string" } },
      },
    },
    motivation: { type: "string", description: "One short encouraging line for the student." },
  },
};

export function getStudentInsights(student: StudentInput, evaluation: Evaluation) {
  const lines = evaluation.subjects
    .map((s) => `- ${s.name}: ${s.marks}/${s.maxMarks} (${s.percent}%, grade ${s.grade})`)
    .join("\n");
  const input = `Student: ${student.name}
Level: ${LEVELS[evaluation.level].label}
Attendance: ${student.attendance}%
Subjects:
${lines}
Overall: ${evaluation.percent}% — verdict ${evaluation.status.toUpperCase()}${evaluation.reasons.length ? ` (${evaluation.reasons.join("; ")})` : ""}
Risk score: ${evaluation.riskScore}/100

Analyse this student's performance and give a practical, specific study plan.`;
  return jsonCall<StudentInsights>(
    `You are an encouraging, practical academic advisor for Indian students at every level, from school to engineering and postgraduate. When useful, recommend free open-source study material (NCERT, NPTEL, SWAYAM, MIT OpenCourseWare, Khan Academy, OpenStax, freeCodeCamp). ${RULES} Match the language to the student level. Be specific to the subjects and numbers given.`,
    input,
    "student_insights",
    studentSchema,
  );
}

const classSchema = {
  type: "object",
  additionalProperties: false,
  required: ["overview", "at_risk", "class_actions"],
  properties: {
    overview: {
      type: "string",
      description: "3-4 sentence summary of the class result for the teacher.",
    },
    at_risk: {
      type: "array",
      maxItems: 8,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "reason", "action"],
        properties: {
          name: { type: "string" },
          reason: { type: "string" },
          action: { type: "string" },
        },
      },
    },
    class_actions: { type: "array", items: { type: "string" }, maxItems: 5 },
  },
};

export function getClassInsights(
  rows: { name: string; attendance: number; evaluation: Evaluation }[],
) {
  const table = rows
    .map(
      (r) =>
        `- ${r.name} [${LEVELS[r.evaluation.level].short}]: ${r.evaluation.status.toUpperCase()}, ${r.evaluation.percent}%, attendance ${r.attendance}%, risk ${r.evaluation.riskScore}, ` +
        r.evaluation.subjects.map((s) => `${s.name} ${s.percent}%`).join(", "),
    )
    .join("\n");
  return jsonCall<ClassInsights>(
    `You are an experienced head teacher advising a class teacher. ${RULES} Be concise, practical and kind. List the students who most need help first.`,
    `Class results (${rows.length} students):\n${table}\n\nGive the teacher an overview, the students at risk with one concrete action each, and whole-class actions.`,
    "class_insights",
    classSchema,
  );
}
