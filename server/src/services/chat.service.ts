import { prisma } from "../db";
import type { ConversationStatus, Role } from "@prisma/client";
import { forbidden, notFound } from "../utils/errors";
import type { ConversationDTO, MessageDTO } from "../../../shared/types";

function toConversationDTO(row: {
  id: string;
  status: ConversationStatus;
  unreadForUser: number;
  unreadForAdmin: number;
  lastMessageAt: Date | null;
  lastMessage?: { body: string } | null;
  user: { id: string; name: string; email: string };
}): ConversationDTO {
  return {
    id: row.id,
    userId: row.user.id,
    userName: row.user.name,
    userEmail: row.user.email,
    status: row.status,
    lastMessageAt: row.lastMessageAt?.toISOString() ?? null,
    lastMessagePreview: row.lastMessage?.body ?? null,
    unreadForUser: row.unreadForUser,
    unreadForAdmin: row.unreadForAdmin,
  };
}

async function getConversationOrThrow(conversationId: string) {
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
  if (!conversation) throw notFound("Conversation not found");
  return conversation;
}

/** Assert the requester can access the conversation (owner or admin). */
function assertAccess(conversation: { userId: string }, userId: string, role: Role): void {
  if (role !== "ADMIN" && conversation.userId !== userId) throw forbidden();
}

export async function listMyConversations(userId: string): Promise<ConversationDTO[]> {
  const rows = await prisma.conversation.findMany({
    where: { userId },
    include: {
      user: { select: { id: true, name: true, email: true } },
      messages: { orderBy: { createdAt: "desc" }, take: 1, select: { body: true } },
    },
    orderBy: { updatedAt: "desc" },
  });
  return rows.map((r) => toConversationDTO({ ...r, lastMessage: r.messages[0] ?? null }));
}

export async function listAllConversations(): Promise<ConversationDTO[]> {
  const rows = await prisma.conversation.findMany({
    include: {
      user: { select: { id: true, name: true, email: true } },
      messages: { orderBy: { createdAt: "desc" }, take: 1, select: { body: true } },
    },
    orderBy: { updatedAt: "desc" },
  });
  return rows.map((r) => toConversationDTO({ ...r, lastMessage: r.messages[0] ?? null }));
}

/** Users get one open conversation; opening reuses an existing OPEN one. */
export async function getOrCreateConversation(userId: string): Promise<ConversationDTO> {
  const existing = await prisma.conversation.findFirst({
    where: { userId, status: "OPEN" },
    include: { user: { select: { id: true, name: true, email: true } } },
  });
  const conversation =
    existing ??
    (await prisma.conversation.create({
      data: { userId },
      include: { user: { select: { id: true, name: true, email: true } } },
    }));
  return toConversationDTO(conversation);
}

export async function listMessages(
  conversationId: string,
  userId: string,
  role: Role
): Promise<MessageDTO[]> {
  const conversation = await getConversationOrThrow(conversationId);
  assertAccess(conversation, userId, role);
  const messages = await prisma.message.findMany({
    where: { conversationId },
    orderBy: { createdAt: "asc" },
  });
  return messages.map((m) => ({
    id: m.id,
    conversationId: m.conversationId,
    senderId: m.senderId,
    body: m.body,
    readAt: m.readAt?.toISOString() ?? null,
    createdAt: m.createdAt.toISOString(),
  }));
}

export async function sendMessage(
  conversationId: string,
  sender: { id: string; role: Role; name: string },
  body: string
): Promise<MessageDTO> {
  const conversation = await getConversationOrThrow(conversationId);
  assertAccess(conversation, sender.id, sender.role);

  const isUserSender = conversation.userId === sender.id;
  const message = await prisma.message.create({
    data: { conversationId, senderId: sender.id, body },
  });

  await prisma.conversation.update({
    where: { id: conversationId },
    data: {
      lastMessageAt: message.createdAt,
      ...(isUserSender ? { unreadForAdmin: { increment: 1 } } : { unreadForUser: { increment: 1 } }),
    },
  });

  return {
    id: message.id,
    conversationId: message.conversationId,
    senderId: message.senderId,
    body: message.body,
    readAt: null,
    createdAt: message.createdAt.toISOString(),
  };
}

/** Mark a conversation read for the reader side; resolves message readAt. */
export async function markConversationRead(
  conversationId: string,
  reader: { id: string; role: Role }
): Promise<void> {
  const conversation = await getConversationOrThrow(conversationId);
  assertAccess(conversation, reader.id, reader.role);
  const isUserReader = conversation.userId === reader.id;

  await prisma.$transaction([
    prisma.message.updateMany({
      where: { conversationId, senderId: { not: reader.id }, readAt: null },
      data: { readAt: new Date() },
    }),
    prisma.conversation.update({
      where: { id: conversationId },
      data: isUserReader ? { unreadForUser: 0 } : { unreadForAdmin: 0 },
    }),
  ]);
}

/** Open/close a conversation. Owner or admin only (mirrors assertAccess). */
export async function setConversationStatus(
  conversationId: string,
  status: ConversationStatus,
  requester: { id: string; role: Role }
): Promise<void> {
  const conversation = await getConversationOrThrow(conversationId);
  assertAccess(conversation, requester.id, requester.role);
  await prisma.conversation.update({ where: { id: conversationId }, data: { status } });
}
