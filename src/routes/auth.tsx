import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PageShell } from "@/components/site/PageShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { isSupabaseConfigured } from "@/lib/env";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Teacher Login — Student Pass-Fail System" },
      { name: "description", content: "Sign in to save your class and get AI result reports." },
      { property: "og:title", content: "Teacher Login — Student Pass-Fail System" },
      {
        property: "og:description",
        content: "Sign in to save your class and get AI result reports.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === "in") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) {
          toast.error(error.message);
          return;
        }
        navigate({ to: "/dashboard" });
      } else {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin + "/dashboard" },
        });
        if (error) {
          toast.error(error.message);
          return;
        }
        toast.success("Check your email to confirm your account.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function oauth(provider: "google" | "lovable") {
    const redirectTo = window.location.origin + "/auth/callback";
    const { error } = await supabase.auth.signInWithOAuth({
      provider: provider === "lovable" ? "google" : provider,
      options: {
        redirectTo,
      },
    });
    if (error) {
      toast.error("Sign-in failed. Please try again.");
      return;
    }
    // Supabase handles the redirect automatically
  }

  if (!isSupabaseConfigured) {
    return (
      <PageShell>
        <section className="mx-auto max-w-md px-4 pt-16">
          <div className="card-ink p-8">
            <p className="text-xs font-bold uppercase tracking-[0.25em] text-muted-foreground">
              Setup required
            </p>
            <h1 className="mt-2 text-3xl font-semibold">Connect Supabase</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Teacher login, saved classes and the chatbot need a Supabase backend. The result
              checker and study pages work without it.
            </p>
            <ol className="mt-5 list-decimal space-y-2 pl-5 text-sm">
              <li>
                Open your Lovable project and go to <b>Cloud → Settings → API keys</b>.
              </li>
              <li>
                Copy the <b>publishable</b> key.
              </li>
              <li>
                Paste it into <code className="font-mono">.env</code> as{" "}
                <code className="font-mono">VITE_SUPABASE_PUBLISHABLE_KEY</code> and{" "}
                <code className="font-mono">SUPABASE_PUBLISHABLE_KEY</code>.
              </li>
              <li>
                Restart the dev server with <code className="font-mono">bun run dev</code>.
              </li>
            </ol>
            <Button asChild variant="paper" className="mt-6">
              <Link to="/">Back to home</Link>
            </Button>
          </div>
        </section>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <section className="mx-auto max-w-md px-4 pt-16">
        <div className="card-ink p-8">
          <h1 className="text-3xl font-semibold">
            {mode === "in" ? "Teacher login" : "Create teacher account"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">Save your class and get AI reports.</p>
          <form onSubmit={submit} className="mt-6 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <Button type="submit" className="w-full" disabled={busy}>
              {mode === "in" ? "Sign in" : "Sign up"}
            </Button>
          </form>
          <div className="mt-4 grid gap-2">
            <Button variant="paper" onClick={() => oauth("google")}>
              Continue with Google
            </Button>
            <Button variant="paper" onClick={() => oauth("lovable")}>
              Continue with Lovable
            </Button>
          </div>
          <button
            className="mt-5 text-sm font-semibold underline"
            onClick={() => setMode(mode === "in" ? "up" : "in")}
          >
            {mode === "in" ? "New here? Create an account" : "Already have an account? Sign in"}
          </button>
        </div>
      </section>
    </PageShell>
  );
}
