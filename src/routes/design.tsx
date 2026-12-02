import { createFileRoute } from "@tanstack/react-router";
import { PageShell } from "@/components/site/PageShell";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ResultStamp } from "@/components/result/ResultStamp";

export const Route = createFileRoute("/design")({
  head: () => ({
    meta: [
      { title: "Design System — Student Pass-Fail System" },
      {
        name: "description",
        content: "Colors, fonts and components of the Student Pass-Fail System frontend.",
      },
      { property: "og:title", content: "Design System — Student Pass-Fail System" },
      {
        property: "og:description",
        content: "The Exam Notebook design: colors, fonts and components.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DesignPage,
});

const SWATCHES = [
  { name: "Paper", cls: "bg-paper", note: "Background" },
  { name: "Ink", cls: "bg-ink", note: "Text & borders" },
  { name: "Highlighter", cls: "bg-highlight", note: "Accent" },
  { name: "Pass", cls: "bg-pass", note: "Success" },
  { name: "Fail", cls: "bg-fail", note: "Danger" },
  { name: "Warn", cls: "bg-warn", note: "Borderline" },
];

function DesignPage() {
  return (
    <PageShell>
      <section className="mx-auto max-w-6xl space-y-14 px-4 pt-12 sm:px-6">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-muted-foreground">
            Frontend design
          </p>
          <h1 className="mt-2 text-5xl font-semibold">
            The <span className="marker">Exam Notebook</span> design
          </h1>
          <p className="mt-3 max-w-2xl text-muted-foreground">
            Graph-paper background, ink-navy text, highlighter accents, hard ink shadows and
            rubber-stamp results.
          </p>
        </div>
        <div>
          <h2 className="mb-4 text-2xl font-semibold">Colors</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {SWATCHES.map((s) => (
              <div key={s.name} className="card-ink overflow-hidden p-0">
                <div className={`h-20 border-b-2 border-ink ${s.cls}`} />
                <div className="p-3">
                  <p className="font-bold">{s.name}</p>
                  <p className="text-xs text-muted-foreground">{s.note}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="grid gap-6 md:grid-cols-3">
          <div className="card-ink p-6">
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              Display · Fraunces
            </p>
            <p className="mt-2 font-display text-4xl">Aa Results</p>
          </div>
          <div className="card-ink p-6">
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              Body · Manrope
            </p>
            <p className="mt-2 text-xl">Clear, friendly reading text.</p>
          </div>
          <div className="card-ink p-6">
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">
              Numbers · JetBrains Mono
            </p>
            <p className="mt-2 font-mono text-3xl font-bold">87.5%</p>
          </div>
        </div>
        <div className="card-ink space-y-6 p-6">
          <h2 className="text-2xl font-semibold">Components</h2>
          <div className="flex flex-wrap gap-3">
            <Button>Primary</Button>
            <Button variant="highlight">Highlight</Button>
            <Button variant="paper">Paper</Button>
            <Button variant="pass">Pass</Button>
            <Button variant="destructive">Delete</Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge variant="pass">Passed</Badge>
            <Badge variant="fail">Failed</Badge>
            <Badge variant="warn">Borderline</Badge>
            <Badge variant="highlight">AI analysis</Badge>
          </div>
          <div className="flex gap-10 py-4">
            <ResultStamp status="pass" />
            <ResultStamp status="fail" />
          </div>
        </div>
      </section>
    </PageShell>
  );
}
