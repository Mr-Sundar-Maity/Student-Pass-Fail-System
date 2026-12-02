export type StudentInsights = {
  summary: string;
  next_exam_outlook: "likely_pass" | "borderline" | "at_risk";
  strengths: string[];
  weak_areas: string[];
  study_plan: { title: string; detail: string }[];
  motivation: string;
};

export type ClassInsights = {
  overview: string;
  at_risk: { name: string; reason: string; action: string }[];
  class_actions: string[];
};
