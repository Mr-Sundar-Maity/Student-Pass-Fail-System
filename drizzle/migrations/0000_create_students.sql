CREATE TABLE public.students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL,
  roll_no text NOT NULL DEFAULT '',
  class_name text NOT NULL DEFAULT '',
  attendance numeric NOT NULL DEFAULT 0 CHECK (attendance >= 0 AND attendance <= 100),
  subjects jsonb NOT NULL DEFAULT '[]'::jsonb,
  last_analysis jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.students TO authenticated;
GRANT ALL ON public.students TO service_role;

ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Teachers view own students" ON public.students
  FOR SELECT TO authenticated USING (auth.uid() = teacher_id);
CREATE POLICY "Teachers add own students" ON public.students
  FOR INSERT TO authenticated WITH CHECK (auth.uid() = teacher_id);
CREATE POLICY "Teachers update own students" ON public.students
  FOR UPDATE TO authenticated USING (auth.uid() = teacher_id) WITH CHECK (auth.uid() = teacher_id);
CREATE POLICY "Teachers delete own students" ON public.students
  FOR DELETE TO authenticated USING (auth.uid() = teacher_id);

CREATE INDEX students_teacher_idx ON public.students (teacher_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER students_touch_updated_at
BEFORE UPDATE ON public.students
FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();