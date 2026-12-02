import { z } from "zod";

export const subjectSchema = z
  .object({
    name: z.string().trim().min(1, "Subject name is required").max(40),
    marks: z.number().min(0),
    maxMarks: z.number().min(1).max(1000),
  })
  .refine((s) => s.marks <= s.maxMarks, { message: "Marks can't exceed max marks" });

export const studentInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(80),
  attendance: z.number().min(0).max(100),
  level: z.enum(["school", "senior", "college", "engineering", "postgrad"]).default("school"),
  subjects: z.array(subjectSchema).min(1, "Add at least one subject").max(12),
});

export type StudentFormInput = z.infer<typeof studentInputSchema>;

const s = (name: string, maxMarks = 100) => ({ name, marks: 0, maxMarks });
export const SUBJECTS_BY_LEVEL: Record<
  string,
  { name: string; marks: number; maxMarks: number }[]
> = {
  school: [s("Mathematics"), s("Science"), s("English"), s("Social Science"), s("Hindi")],
  senior: [s("Physics"), s("Chemistry"), s("Mathematics"), s("English"), s("Computer Science")],
  college: [
    s("Core Paper 1"),
    s("Core Paper 2"),
    s("Elective"),
    s("English"),
    s("Environmental Studies"),
  ],
  engineering: [
    s("Engineering Mathematics"),
    s("Data Structures"),
    s("Digital Electronics"),
    s("Computer Networks"),
    s("Lab Practical", 50),
  ],
  postgrad: [
    s("Research Methodology"),
    s("Core Subject 1"),
    s("Core Subject 2"),
    s("Elective"),
    s("Project", 50),
  ],
};

export const DEFAULT_SUBJECTS = [
  { name: "Mathematics", marks: 0, maxMarks: 100 },
  { name: "Science", marks: 0, maxMarks: 100 },
  { name: "English", marks: 0, maxMarks: 100 },
  { name: "Social Science", marks: 0, maxMarks: 100 },
  { name: "Hindi", marks: 0, maxMarks: 100 },
];

/** Parse a subjects JSON column into typed scores, dropping malformed rows. */
export function parseSubjects(value: unknown): { name: string; marks: number; maxMarks: number }[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row) => {
    const parsed = subjectSchema.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
}
