import { useState, type FormEvent } from "react";
import type { UserDTO } from "@shared/types";
import { apiPatch } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { Badge, Card } from "@/components/ui";
import { PageHeader } from "@/components/AppLayout";
import { formatDate } from "@/lib/format";

export function SettingsPage() {
  const { user, setUser } = useAuth();
  const { toast } = useToast();
  const [name, setName] = useState(user?.name ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [profileBusy, setProfileBusy] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileBusy(true);
    try {
      const { user: updated } = await apiPatch<{ user: UserDTO }>("/api/auth/me", { name });
      setUser(updated);
      toast("success", "Profile updated");
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Update failed");
    } finally {
      setProfileBusy(false);
    }
  };

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast("error", "New password must be at least 8 characters");
      return;
    }
    if (newPassword !== confirm) {
      toast("error", "Passwords do not match");
      return;
    }
    setPwBusy(true);
    try {
      await apiPatch("/api/auth/me", { currentPassword, newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setConfirm("");
      toast("success", "Password changed");
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Password change failed");
    } finally {
      setPwBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Settings" subtitle="Manage your profile, security and account details." />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="p-6 lg:col-span-2">
          <h3 className="text-sm font-bold text-ink-900">Profile</h3>
          <form onSubmit={(e) => void saveProfile(e)} className="mt-4 space-y-4">
            <div>
              <label className="label" htmlFor="set-name">Full name</label>
              <input id="set-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div>
              <label className="label" htmlFor="set-email">Email</label>
              <input id="set-email" className="input" value={user?.email ?? ""} disabled />
              <p className="mt-1.5 text-xs text-ink-400">Email changes require contacting support (admin).</p>
            </div>
            <button type="submit" disabled={profileBusy} className="btn-primary">
              {profileBusy ? "Saving…" : "Save profile"}
            </button>
          </form>
        </Card>

        <div className="space-y-4">
          <Card className="p-5">
            <h3 className="text-sm font-bold text-ink-900">Account</h3>
            <dl className="mt-3 space-y-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-ink-500">Role</dt>
                <dd>{user?.role === "ADMIN" ? <Badge tone="violet">Admin</Badge> : <Badge tone="slate">Creator</Badge>}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-500">Email verified</dt>
                <dd>{user?.emailVerified ? <Badge tone="green">Verified</Badge> : <Badge tone="amber">Pending</Badge>}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-500">Member since</dt>
                <dd className="font-medium text-ink-700">{user ? formatDate(user.createdAt) : "—"}</dd>
              </div>
            </dl>
          </Card>

          <Card className="p-5">
            <h3 className="text-sm font-bold text-ink-900">Security</h3>
            <p className="mt-1 text-xs text-ink-500">Platform tokens are encrypted at rest and never shown here.</p>
            <form onSubmit={(e) => void changePassword(e)} className="mt-4 space-y-3">
              <div>
                <label className="label" htmlFor="pw-current">Current password</label>
                <input id="pw-current" type="password" autoComplete="current-password" className="input"
                  value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required />
              </div>
              <div>
                <label className="label" htmlFor="pw-new">New password</label>
                <input id="pw-new" type="password" autoComplete="new-password" className="input"
                  value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required />
              </div>
              <div>
                <label className="label" htmlFor="pw-confirm">Confirm new password</label>
                <input id="pw-confirm" type="password" autoComplete="new-password" className="input"
                  value={confirm} onChange={(e) => setConfirm(e.target.value)} required />
              </div>
              <button type="submit" disabled={pwBusy} className="btn-secondary w-full">
                {pwBusy ? "Updating…" : "Change password"}
              </button>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
