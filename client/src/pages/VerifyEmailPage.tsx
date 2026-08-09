import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { apiPost } from "@/api/client";
import { AuthShell } from "@/components/AuthShell";

type State = "verifying" | "success" | "error";

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [state, setState] = useState<State>("verifying");
  const ran = useRef(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    (async () => {
      if (!token) {
        setState("error");
        return;
      }
      try {
        await apiPost("/api/auth/verify-email", { token });
        setState("success");
      } catch {
        setState("error");
      }
    })();
  }, [token]);

  return (
    <AuthShell
      title="Email verification"
      subtitle={state === "verifying" ? "Confirming your email…" : "Account status"}
      footer={
        <Link to="/login" className="font-semibold text-brand-500 hover:text-brand-400">
          Go to sign in
        </Link>
      }
    >
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        {state === "verifying" && (
          <div className="h-10 w-10 animate-spin rounded-full border-4 border-brand-200 border-t-brand-600" />
        )}
        {state === "success" && (
          <>
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-xl text-emerald-600">✓</div>
            <p className="text-sm font-medium text-ink-700">Your email is verified. You can sign in now.</p>
          </>
        )}
        {state === "error" && (
          <>
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-xl text-rose-600">✕</div>
            <p className="max-w-xs text-sm text-ink-600">
              This verification link is invalid or has expired. Sign in and request a new one.
            </p>
          </>
        )}
      </div>
    </AuthShell>
  );
}
