import type { Server as HttpServer } from "http";
import { Server } from "socket.io";
import { prisma } from "../db";
import { config } from "../config";
import { verifyAccessToken } from "../utils/tokens";

let io: Server | null = null;

/**
 * Initializes Socket.IO with JWT-authenticated connections.
 * Users join `user:{id}`; admins additionally join `admins`.
 */
export function initSocket(httpServer: HttpServer): Server {
  io = new Server(httpServer, {
    cors: {
      origin: config.appUrl,
      credentials: true,
    },
    transports: ["websocket", "polling"],
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token as string | undefined;
      if (!token) return next(new Error("unauthorized"));
      const payload = verifyAccessToken(token);
      const user = await prisma.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, role: true },
      });
      if (!user) return next(new Error("unauthorized"));
      socket.data.userId = user.id;
      socket.data.role = user.role;
      next();
    } catch {
      next(new Error("unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const { userId, role } = socket.data;
    socket.join(`user:${userId}`);
    if (role === "ADMIN") socket.join("admins");
  });

  return io;
}

export function getIO(): Server {
  if (!io) throw new Error("Socket.IO has not been initialized");
  return io;
}

/** Emit an event to a specific user's room. */
export function emitToUser(userId: string, event: string, payload: unknown): void {
  getIO().to(`user:${userId}`).emit(event, payload);
}

/** Emit an event to all connected admins. */
export function emitToAdmins(event: string, payload: unknown): void {
  getIO().to("admins").emit(event, payload);
}
