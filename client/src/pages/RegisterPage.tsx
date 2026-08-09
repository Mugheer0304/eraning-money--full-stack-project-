import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { ApiError } from "@/api/client";
import { AuthLink, AuthShell } from "@/components/AuthShell";

export function RegisterPage() {
  const { register } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 8) {
      toast("error", "Password must be at least 8 characters");
      return;
    }
    setBusy(true);
    try {
      await register(email, name, password);
      toast("success", "Account created — check your email to verify your address.");
      navigate("/login");
    } catch (err) {
      toast("error", err instanceof ApiError ? err.message : "Registration failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Create your account"
      subtitle="Join free — connect platforms and start tracking earnings."
      footer={
        <>
          Already have an account? <AuthLink to="/login">Sign in</AuthLink>
        </>
      }
    >
      <form onSubmit={(e) => void submit(e)} className="space-y-4">
        <div>
          <label className="label" htmlFor="name">Full name</label>
          <input id="name" type="text" autoComplete="name" required className="input" placeholder="Alex Creator"
            value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input id="email" type="email" autoComplete="email" required className="input" placeholder="you@example.com"
            value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input id="password" type="password" autoComplete="new-password" required className="input"
            placeholder="At least 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} />
          <p className="mt-1.5 text-xs text-ink-400">We&apos;ll email you a verification link after signup.</p>
        </div>
        <button type="submit" disabled={busy} className="btn-primary w-full py-2.5">
          {busy ? "Creating account…" : "Create account"}
        </button>
        <p className="text-center text-xs text-ink-400">
          By continuing you agree to the{" "}
          <Link to="/register" className="underline hover:text-ink-600">terms</Link>.
        </p>
      </form>
    </AuthShell>
  );
}
