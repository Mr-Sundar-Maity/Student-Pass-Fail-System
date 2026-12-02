import { Link } from "@tanstack/react-router";
import { Logo } from "./Logo";
import { MIN_ATTENDANCE_PERCENT, PASS_MARK_PERCENT } from "@/lib/result-rules";

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t-2 border-ink bg-card">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-3">
        <div className="space-y-3">
          <Logo />
          <p className="max-w-xs text-sm text-muted-foreground">
            Smart result checking for schools. Rules decide pass or fail; AI explains why and what
            to do next.
          </p>
        </div>
        <div className="text-sm">
          <p className="mb-2 font-bold uppercase tracking-widest text-muted-foreground">Explore</p>
          <ul className="space-y-1.5 font-semibold">
            <li>
              <Link to="/check" className="hover:marker">
                Check my result
              </Link>
            </li>
            <li>
              <Link to="/dashboard" className="hover:marker">
                Teacher dashboard
              </Link>
            </li>
            <li>
              <Link to="/design" className="hover:marker">
                Design system
              </Link>
            </li>
          </ul>
        </div>
        <div className="text-sm">
          <p className="mb-2 font-bold uppercase tracking-widest text-muted-foreground">Rules</p>
          <ul className="space-y-1.5">
            <li>
              Pass mark: <b className="font-mono">{PASS_MARK_PERCENT}%</b> in every subject
            </li>
            <li>
              Minimum attendance: <b className="font-mono">{MIN_ATTENDANCE_PERCENT}%</b>
            </li>
          </ul>
        </div>
      </div>
      <div className="border-t border-border py-4 text-center text-xs text-muted-foreground">
        © {new Date().getFullYear()} Student Pass-Fail System
      </div>
    </footer>
  );
}
