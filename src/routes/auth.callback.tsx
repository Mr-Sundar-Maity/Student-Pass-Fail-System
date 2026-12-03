import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageShell } from "@/components/site/PageShell";

export const Route = createFileRoute("/auth/callback")({
  component: AuthCallback,
});

function AuthCallback() {
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;

    async function handleAuthCallback() {
      try {
        const params = new URLSearchParams(window.location.search);
        const hashParams = new URLSearchParams(window.location.hash.slice(1));
        const errorParam = params.get("error") || hashParams.get("error");
        const errorDescription =
          params.get("error_description") || hashParams.get("error_description");
        if (errorParam) {
          if (active) {
            toast.error(errorDescription || "Sign-in failed. Please try again.");
            navigate({ to: "/auth", replace: true });
          }
          return;
        }

        // getSession waits for Supabase's automatic URL detection and PKCE exchange.
        // Exchanging the same one-time code here would race with that initialization.
        const { data, error } = await supabase.auth.getSession();

        if (error || !data?.session) {
          if (active) {
            toast.error("Sign-in failed. Please try again.");
            navigate({ to: "/auth", replace: true });
          }
          return;
        }

        if (active) {
          navigate({ to: "/dashboard", replace: true });
        }
      } catch {
        if (active) {
          toast.error("Sign-in failed. Please try again.");
          navigate({ to: "/auth", replace: true });
        }
      }
    }

    handleAuthCallback();

    return () => {
      active = false;
    };
  }, [navigate]);

  return (
    <PageShell>
      <section className="mx-auto max-w-md px-4 pt-16">
        <div className="card-ink p-8 text-center">
          <div className="inline-flex h-12 w-12 rounded-full bg-primary items-center justify-center mx-auto mb-4 animate-spin">
            <svg
              className="h-6 w-6 text-white"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
              />
            </svg>
          </div>
          <h2 className="text-2xl font-semibold">Signing in with Google…</h2>
          <p className="mt-2 text-sm text-muted-foreground">
            Please wait while we complete your authentication.
          </p>
        </div>
      </section>
    </PageShell>
  );
}
