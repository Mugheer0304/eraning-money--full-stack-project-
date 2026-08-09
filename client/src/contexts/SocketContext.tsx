import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { io, type Socket } from "socket.io-client";
import { useAuth } from "./AuthContext";
import { attemptRefresh, getStoredTokens } from "@/api/client";

interface SocketContextValue {
  socket: Socket | null;
  connected: boolean;
}

const SocketContext = createContext<SocketContextValue>({ socket: null, connected: false });

export function SocketProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!user) {
      setSocket(null);
      setConnected(false);
      return;
    }

    // Same-origin connection; in dev Vite proxies /socket.io to the API.
    const connectWithToken = (token?: string) =>
      io({ auth: { token }, transports: ["websocket", "polling"] });

    let s = connectWithToken(getStoredTokens()?.accessToken);
    setSocket(s);

    s.on("connect", () => setConnected(true));
    s.on("disconnect", () => setConnected(false));

    // Access tokens expire every 15m: on a rejected reconnect, refresh the
    // token and reconnect instead of silently losing realtime.
    s.on("connect_error", () => {
      void attemptRefresh().then((ok) => {
        if (!ok) return;
        s.disconnect();
        s = connectWithToken(getStoredTokens()?.accessToken);
        setSocket(s);
        s.on("connect", () => setConnected(true));
        s.on("disconnect", () => setConnected(false));
      });
    });

    return () => {
      s.disconnect();
      setSocket(null);
      setConnected(false);
    };
  }, [user]);

  return <SocketContext.Provider value={{ socket, connected }}>{children}</SocketContext.Provider>;
}

export function useSocket(): SocketContextValue {
  return useContext(SocketContext);
}
