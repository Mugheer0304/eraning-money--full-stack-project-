import { useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useSocket } from "@/contexts/SocketContext";
import { ChatWidget } from "@/components/ChatWidget";
import { cx } from "@/lib/format";
import type { ReactNode } from "react";

const NAV = [
  { to: "/", label: "Dashboard", icon: "▦", end: true },
  { to: "/platforms", label: "Platforms", icon: "⬡" },
  { to: "/earnings", label: "Earnings", icon: "₿" },
  { to: "/records", label: "Records", icon: "☰" },
  { to: "/reports", label: "Reports", icon: "⤓" },
  { to: "/settings", label: "Settings", icon: "⚙" },
];

function Brand() {
  return (
    <div className="flex items-center gap-2.5 px-5 py-5">
      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-lg shadow-brand-900/40">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 19V8l8 5 8-5v11" />
        </svg>
      </div>
      <div className="leading-tight">
        <p className="text-[15px] font-extrabold tracking-tight text-white">CreatorPulse</p>
        <p className="text-[11px] font-medium text-ink-400">Monetization dashboard</p>
      </div>
    </div>
  );
}

function NavItem({ to, label, icon, end }: { to: string; label: string; icon: string; end?: boolean }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cx(
          "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-semibold transition-all",
          isActive ? "bg-brand-600/20 text-white shadow-inner" : "text-ink-400 hover:bg-ink-800 hover:text-ink-100"
        )
      }
    >
      <span className="w-5 text-center text-base leading-none opacity-80">{icon}</span>
      {label}
    </NavLink>
  );
}

function Sidebar() {
  const { user } = useAuth();
  return (
    <div className="flex h-full flex-col bg-ink-900">
      <Brand />
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
        {NAV.map((item) => (
          <NavItem key={item.to} {...item} />
        ))}
        {user?.role === "ADMIN" && (
          <>
            <p className="px-3 pb-1 pt-4 text-[10px] font-bold uppercase tracking-widest text-ink-500">Admin</p>
            <NavItem to="/admin" label="Overview" icon="⌁" />
            <NavItem to="/admin/chat" label="Chat inbox" icon="✉" />
          </>
        )}
      </nav>
      <div className="border-t border-ink-800 p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-ink-600 to-ink-700 text-sm font-bold text-white">
            {user?.name?.charAt(0).toUpperCase() ?? "?"}
          </div>
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-semibold text-white">{user?.name}</p>
            <p className="truncate text-[11px] text-ink-400">
              {user?.email}
              {user?.role === "ADMIN" && <span className="ml-1 rounded bg-brand-600/30 px-1 py-px text-[10px] font-bold text-brand-300">ADMIN</span>}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function PageHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-ink-900">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-ink-500">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const { connected } = useSocket();
  const [mobileOpen, setMobileOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <div className="flex h-screen overflow-hidden bg-ink-100">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block">
        <Sidebar />
      </aside>

      {/* Mobile sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink-900/60" onClick={() => setMobileOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 animate-fade-in">
            <Sidebar />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-ink-200 bg-white/80 px-4 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button className="btn-ghost btn-sm !px-2 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Open menu">
              ☰
            </button>
            <div className="flex items-center gap-2 text-xs font-medium text-ink-400">
              <span
                className={cx("h-2 w-2 rounded-full", connected ? "bg-emerald-500" : "bg-amber-400")}
                title={connected ? "Realtime connected" : "Realtime disconnected"}
              />
              {connected ? "Live" : "Offline"}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden rounded-md bg-ink-100 px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-ink-500 sm:inline">
              {user?.role === "ADMIN" ? "Admin" : "Creator"}
            </span>
            <button className="btn-secondary btn-sm" onClick={() => void handleLogout()}>
              Sign out
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div key={location.pathname} className="mx-auto max-w-6xl animate-fade-in">
            <Outlet />
          </div>
        </main>
      </div>

      {user?.role !== "ADMIN" && <ChatWidget />}
    </div>
  );
}
export { PageHeader };
