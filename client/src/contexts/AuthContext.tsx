import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { AuthTokensDTO, UserDTO } from "@shared/types";
import { apiGet, apiPost, clearTokens, getStoredTokens, storeTokens } from "@/api/client";

interface AuthContextValue {
  user: UserDTO | null;
  initializing: boolean;
  login: (email: string, password: string) => Promise<UserDTO>;
  register: (email: string, name: string, password: string) => Promise<UserDTO>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  setUser: (user: UserDTO) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserDTO | null>(null);
  const [initializing, setInitializing] = useState(true);

  // Restore the session on first load.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!getStoredTokens()) {
        setInitializing(false);
        return;
      }
      try {
        const { user } = await apiGet<{ user: UserDTO }>("/api/auth/me");
        if (!cancelled) setUser(user);
      } catch {
        clearTokens();
      } finally {
        if (!cancelled) setInitializing(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const tokens = await apiPost<AuthTokensDTO>("/api/auth/login", { email, password });
    storeTokens(tokens);
    setUser(tokens.user);
    return tokens.user;
  }, []);

  const register = useCallback(async (email: string, name: string, password: string) => {
    const { user } = await apiPost<{ user: UserDTO }>("/api/auth/register", { email, name, password });
    return user;
  }, []);

  const logout = useCallback(async () => {
    const stored = getStoredTokens();
    try {
      if (stored) await apiPost("/api/auth/logout", { refreshToken: stored.refreshToken });
    } catch {
      /* best-effort: local state is cleared regardless */
    }
    clearTokens();
    setUser(null);
  }, []);

  const refreshUser = useCallback(async () => {
    const { user } = await apiGet<{ user: UserDTO }>("/api/auth/me");
    setUser(user);
  }, []);

  return (
    <AuthContext.Provider value={{ user, initializing, login, register, logout, refreshUser, setUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
