CREATE TABLE public.student_scores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  teacher_id uuid NOT NULL DEFAULT auth.uid(),
  label text NOT NULL DEFAULT 'Test',
  subjects jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_scores TO authenticated;
GRANT ALL ON public.student_scores TO service_role;
ALTER TABLE public.student_scores ENABLE ROW LEVEL SECURITY;
CREATE POLICY "teacher reads own scores" ON public.student_scores FOR SELECT TO authenticated USING (teacher_id = auth.uid());
CREATE POLICY "teacher adds own scores" ON public.student_scores FOR INSERT TO authenticated WITH CHECK (teacher_id = auth.uid() AND EXISTS (SELECT 1 FROM public.students s WHERE s.id = student_id AND s.teacher_id = auth.uid()));
CREATE POLICY "teacher deletes own scores" ON public.student_scores FOR DELETE TO authenticated USING (teacher_id = auth.uid());
CREATE INDEX student_scores_student_idx ON public.student_scores(student_id, created_at);
INSERT INTO public.student_scores (student_id, teacher_id, label, subjects, created_at)
SELECT id, teacher_id, 'Test 1', subjects, created_at FROM public.students;