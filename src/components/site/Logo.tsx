import { Link } from "@tanstack/react-router";

export function Logo() {
  return (
    <Link to="/" className="group flex items-center gap-2.5">
      <span className="grid h-9 w-9 place-items-center rounded-lg border-2 border-ink bg-highlight font-mono text-sm font-extrabold shadow-ink-sm transition-transform group-hover:-rotate-6">
        P/F
      </span>
      <span className="font-display text-lg font-semibold leading-none tracking-tight">
        Student Pass-Fail
        <span className="block font-sans text-[10px] font-bold uppercase tracking-[0.22em] text-muted-foreground">
          System · AI
        </span>
      </span>
    </Link>
  );
}
