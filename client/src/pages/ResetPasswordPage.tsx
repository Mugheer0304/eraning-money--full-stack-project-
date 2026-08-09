import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useToast } from "@/contexts/ToastContext";
import { ApiError, apiPost } from "@/api/client";
import { AuthShell } from "@/components/AuthShell";

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const { toast } = useToast();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) {
      toast("error", "This reset link is incomplete. Request a new one.");
      return;
    }
    if (password.length < 8) {
      toast("error", "Password must be at least 8 characters");
      return;
    }
    if (password !== confirm) {
      toast("error", "Passwords do not match");
      return;
    }
    setBusy(true);
    try {
      await apiPost("/api/auth/reset-password", { token, password });
      toast("success", "Password updated — you can sign in now.");
      navigate("/login");
    } catch (err) {
      toast("error", err instanceof ApiError ? err.message : "Reset failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Pick a strong password you haven't used before."
      footer={
        <>
          <Link to="/forgot-password" className="font-semibold text-brand-500 hover:text-brand-400">
            Request a new link
          </Link>
        </>
      }
    >
      {!token ? (
        <div className="py-4 text-sm text-ink-600">This reset link is invalid or incomplete.</div>
      ) : (
        <form onSubmit={(e) => void submit(e)} className="space-y-4">
          <div>
            <label className="label" htmlFor="password">New password</label>
            <input id="password" type="password" autoComplete="new-password" required className="input"
              placeholder="At least 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="confirm">Confirm password</label>
            <input id="confirm" type="password" autoComplete="new-password" required className="input"
              placeholder="Repeat password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
          </div>
          <button type="submit" disabled={busy} className="btn-primary w-full py-2.5">
            {busy ? "Updating…" : "Update password"}
          </button>
        </form>
      )}
    </AuthShell>
  );
}