import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { evaluateStudent, LEVELS, LEVEL_KEYS } from "./result-rules";
import { parseSubjects } from "./student-schema";
import { generateAiText } from "./gemini.server";

/** Send one message to the AI assistant; it sees the teacher's saved class and the pass/fail rules. */
export const sendChatMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((d: unknown) => z.object({ content: z.string().trim().min(1).max(4000) }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    const { error: insErr } = await sb
      .from("chat_messages")
      .insert({ role: "user", content: data.content, user_id: context.userId });
    if (insErr) throw new Error("Couldn't save your message");

    const [{ data: history }, { data: students }] = await Promise.all([
      sb
        .from("chat_messages")
        .select("role, content")
        .order("created_at", { ascending: true })
        .limit(60),
      sb
        .from("students")
        .select("name, roll_no, class_name, attendance, subjects, level")
        .limit(100),
    ]);

    const classData = (students ?? [])
      .map((s) => {
        const ev = evaluateStudent({
          name: s.name,
          attendance: Number(s.attendance),
          subjects: parseSubjects(s.subjects),
          level: s.level,
        });
        return (
          `- ${s.name} [${LEVELS[ev.level].short}] (class ${s.class_name || "-"}, roll ${s.roll_no || "-"}): ${ev.status.toUpperCase()}, ${ev.percent}%, grade ${ev.grade}, attendance ${s.attendance}%, risk ${ev.riskScore}/100; ` +
          ev.subjects.map((x) => `${x.name} ${x.marks}/${x.maxMarks}`).join(", ") +
          (ev.reasons.length ? ` | reasons: ${ev.reasons.join("; ")}` : "")
        );
      })
      .join("\n");

    const instructions = `You are the helpful assistant of "Student Pass-Fail System", like ChatGPT. Reply in the user's language (Hindi, English or Hinglish). Use markdown.
For clear voice playback: when the user writes Hindi or Roman Hinglish, reply in simple conversational Hindi using Devanagari script unless they explicitly ask for Roman script. When the user writes English, reply in English.
You help students of every level, from school to engineering and postgraduate, and their teachers: explain concepts, make study plans and predict pass/fail. Answers may be read aloud, so keep them clear and fairly short unless asked for detail.
When recommending study material, prefer free open-source resources with links: NCERT (ncert.nic.in/textbook.php), Khan Academy, NPTEL (nptel.ac.in), SWAYAM, MIT OpenCourseWare (ocw.mit.edu), OpenStax (openstax.org), freeCodeCamp, GeeksforGeeks.
Pass rules by level: ${LEVEL_KEYS.map((k) => `${LEVELS[k].label}: every subject >= ${LEVELS[k].passMark}%, attendance >= ${LEVELS[k].minAttendance}%`).join("; ")}. These verdicts are already computed below; never contradict them.
The user's saved students (${students?.length ?? 0}):
${classData || "(no students saved yet)"}`;

    let reply = "";
    try {
      const conversation = (history ?? []).map((message) => ({
        role: message.role as "user" | "assistant",
        content: message.content,
      }));
      reply = await generateAiText([
        { role: "system", content: instructions },
        ...conversation,
        { role: "user", content: data.content },
      ]);
      if (!reply) {
        return { ok: false as const, error: "AI ne khaali jawab diya. Dobara try karein." };
      }
    } catch (e) {
      console.error("chat AI failed", e);
      if (e instanceof Error && e.message === "GEMINI_API_KEY not set") {
        return {
          ok: false as const,
          error:
            "AI configure nahi hai. Vercel Settings → Environment Variables mein GEMINI_API_KEY add karke redeploy karein.",
        };
      }
      return {
        ok: false as const,
        error: "AI abhi jawab nahi de paaya. Thodi der baad try karein.",
      };
    }
    if (!reply) return { ok: false as const, error: "AI ne khaali jawab diya. Dobara try karein." };
    const { error: e2 } = await sb
      .from("chat_messages")
      .insert({ role: "assistant", content: reply, user_id: context.userId });
    if (e2) console.error("save reply failed", e2);
    return { ok: true as const };
  });
