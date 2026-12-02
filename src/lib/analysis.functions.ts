import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { evaluateStudent } from "./result-rules";
import { parseSubjects, studentInputSchema } from "./student-schema";
import { getClassInsights, getStudentInsights } from "./ai-analysis.server";
import type { Json } from "@/integrations/supabase/types";

/** Public: a student checks their own marks. Nothing is stored. */
export const analyzeStudent = createServerFn({ method: "POST" })
  .validator((data: unknown) => studentInputSchema.parse(data))
  .handler(async ({ data }) => {
    const evaluation = evaluateStudent(data);
    const ai = await getStudentInsights(data, evaluation);
    return { evaluation, ai };
  });

/** Teacher: analyse one saved student and store the result on the record. */
export const analyzeSavedStudent = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((data: unknown) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data, context }) => {
    const { data: row, error } = await context.supabase
      .from("students")
      .select("id, name, attendance, subjects, level")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error("Couldn't load this student");
    if (!row) throw new Error("Student not found");

    const input = {
      name: row.name,
      attendance: Number(row.attendance),
      subjects: parseSubjects(row.subjects),
      level: row.level,
    };
    const evaluation = evaluateStudent(input);
    const ai = await getStudentInsights(input, evaluation);

    if (ai.ok) {
      const analysis = { insights: ai.data, analyzed_at: new Date().toISOString() };
      await context.supabase
        .from("students")
        .update({ last_analysis: analysis as unknown as Json })
        .eq("id", row.id);
    }
    return { evaluation, ai };
  });

/** Teacher: AI overview of the whole class. */
export const analyzeClass = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data: rows, error } = await context.supabase
      .from("students")
      .select("name, attendance, subjects, level")
      .order("created_at", { ascending: true })
      .limit(80);
    if (error) throw new Error("Couldn't load your students");
    if (!rows || rows.length === 0)
      return { ok: false as const, error: "Add some students first." };

    const evaluated = rows.map((r) => {
      const input = {
        name: r.name,
        attendance: Number(r.attendance),
        subjects: parseSubjects(r.subjects),
        level: r.level,
      };
      return { name: r.name, attendance: input.attendance, evaluation: evaluateStudent(input) };
    });
    return getClassInsights(evaluated);
  });
