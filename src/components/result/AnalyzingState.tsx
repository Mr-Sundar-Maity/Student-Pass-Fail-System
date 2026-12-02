export function AnalyzingState({ label = "AI is reading the marks…" }: { label?: string }) {
  return (
    <div className="relative overflow-hidden rounded-lg border-2 border-dashed border-ink/40 bg-card p-6">
      <div className="absolute inset-x-0 h-0.5 animate-scan bg-highlight shadow-ink-sm" />
      <div className="space-y-3">
        <div className="h-3 w-2/3 rounded bg-muted" />
        <div className="h-3 w-5/6 rounded bg-muted" />
        <div className="h-3 w-1/2 rounded bg-muted" />
      </div>
      <p className="mt-4 text-sm font-semibold text-muted-foreground">{label}</p>
    </div>
  );
}
