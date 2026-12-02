import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BrainCircuit,
  ClipboardCheck,
  GraduationCap,
  LineChart,
  School,
  Sparkles,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageShell } from "@/components/site/PageShell";
import { HeroReportCard } from "@/components/site/HeroReportCard";
import { MIN_ATTENDANCE_PERCENT, PASS_MARK_PERCENT } from "@/lib/result-rules";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Student Pass-Fail System — AI result checker for schools" },
      {
        name: "description",
        content:
          "Check pass or fail instantly, see weak subjects, and get an AI study plan. Teachers get class-wide AI reports.",
      },
      { property: "og:title", content: "Student Pass-Fail System — AI result checker" },
      {
        property: "og:description",
        content:
          "Instant pass/fail results with AI study plans for students and class reports for teachers.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const STEPS = [
  {
    icon: ClipboardCheck,
    title: "Enter marks",
    text: "Subject marks, max marks and attendance — in under a minute.",
  },
  {
    icon: School,
    title: "Rules decide",
    text: `Every subject needs ${PASS_MARK_PERCENT}% and attendance needs ${MIN_ATTENDANCE_PERCENT}%. No guesswork.`,
  },
  {
    icon: BrainCircuit,
    title: "AI explains",
    text: "Strengths, weak spots, next-exam outlook and a step-by-step study plan.",
  },
];

function Index() {
  return (
    <PageShell>
      {/* Hero */}
      <section className="mx-auto grid max-w-6xl items-center gap-14 px-4 pb-20 pt-14 sm:px-6 md:pt-20 lg:grid-cols-[1.15fr_1fr]">
        <div className="animate-rise">
          <span className="inline-flex items-center gap-2 rounded-full border-2 border-ink bg-card px-3 py-1 text-xs font-bold uppercase tracking-widest shadow-ink-sm">
            <Sparkles className="h-3.5 w-3.5" /> AI-powered result analysis
          </span>
          <h1 className="mt-6 text-5xl font-semibold leading-[1.02] sm:text-6xl lg:text-7xl">
            Know who will <span className="marker italic">pass</span> — and help the rest get there.
          </h1>
          <p className="mt-6 max-w-xl text-lg text-muted-foreground">
            Student Pass-Fail System checks results instantly, flags students at risk, and gives
            every learner a personal AI study plan.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg" variant="highlight">
              <Link to="/check">
                <GraduationCap /> Check my result
              </Link>
            </Button>
            <Button asChild size="lg" variant="paper">
              <Link to="/dashboard">
                <Users /> I'm a teacher <ArrowRight />
              </Link>
            </Button>
          </div>
          <dl className="mt-10 grid max-w-lg grid-cols-3 gap-4 border-t-2 border-dashed border-border pt-6">
            <div>
              <dt className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                Pass mark
              </dt>
              <dd className="font-mono text-2xl font-extrabold">{PASS_MARK_PERCENT}%</dd>
            </div>
            <div>
              <dt className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                Attendance
              </dt>
              <dd className="font-mono text-2xl font-extrabold">{MIN_ATTENDANCE_PERCENT}%</dd>
            </div>
            <div>
              <dt className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
                AI plan
              </dt>
              <dd className="font-mono text-2xl font-extrabold">~10s</dd>
            </div>
          </dl>
        </div>
        <HeroReportCard />
      </section>

      {/* Audiences */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid gap-6 md:grid-cols-2">
          <div className="card-ink p-8">
            <GraduationCap className="h-8 w-8" />
            <h2 className="mt-4 text-3xl font-semibold">For students</h2>
            <p className="mt-2 text-muted-foreground">
              Type in your marks and see your result with a clear reason. The AI tells you exactly
              which subject to focus on and how.
            </p>
            <ul className="mt-5 space-y-2 text-sm font-semibold">
              <li>✓ Instant pass / fail with grade</li>
              <li>✓ Subject-wise bars against the pass line</li>
              <li>✓ Personal study plan and next-exam outlook</li>
            </ul>
            <Button asChild variant="highlight" className="mt-6">
              <Link to="/check">
                Check my result <ArrowRight />
              </Link>
            </Button>
          </div>
          <div className="card-ink bg-primary p-8 text-primary-foreground">
            <LineChart className="h-8 w-8" />
            <h2 className="mt-4 text-3xl font-semibold">For teachers</h2>
            <p className="mt-2 opacity-80">
              Log in, save your class once, and see who passed, who failed and who is at risk — with
              an AI report for the whole class.
            </p>
            <ul className="mt-5 space-y-2 text-sm font-semibold">
              <li>✓ Saved student records, private to you</li>
              <li>✓ Pass rate, averages and risk scores</li>
              <li>✓ AI class report with actions per student</li>
            </ul>
            <Button asChild variant="paper" className="mt-6">
              <Link to="/dashboard">
                Open teacher dashboard <ArrowRight />
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="mx-auto max-w-6xl px-4 pt-24 sm:px-6">
        <p className="text-xs font-bold uppercase tracking-[0.25em] text-muted-foreground">
          How it works
        </p>
        <h2 className="mt-2 max-w-2xl text-4xl font-semibold">
          Fair rules first. Smart advice second.
        </h2>
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <div key={s.title} className="relative rounded-xl border-2 border-ink bg-card p-6">
              <span className="absolute -top-4 left-6 rounded-md border-2 border-ink bg-highlight px-2 font-mono text-sm font-extrabold">
                0{i + 1}
              </span>
              <s.icon className="mt-2 h-7 w-7" />
              <h3 className="mt-3 text-xl font-semibold">{s.title}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{s.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-6xl px-4 pt-24 sm:px-6">
        <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border-2 border-ink bg-highlight p-10 shadow-ink-lg md:flex-row md:items-center">
          <h2 className="max-w-xl text-4xl font-semibold">
            Results day doesn't have to be a surprise.
          </h2>
          <Button asChild size="lg">
            <Link to="/check">
              Try it now <ArrowRight />
            </Link>
          </Button>
        </div>
      </section>
    </PageShell>
  );
}
