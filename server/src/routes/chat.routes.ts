import { Router } from "express";
import { asyncHandler } from "../utils/asyncHandler";
import { requireAuth, type AuthedRequest } from "../middleware/auth";
import { validateBody, validateParams } from "../middleware/validate";
import {
  getOrCreateConversation,
  listAllConversations,
  listMessages,
  listMyConversations,
  markConversationRead,
  sendMessage,
  setConversationStatus,
} from "../services/chat.service";
import { prisma } from "../db";
import { emitToAdmins, emitToUser } from "../socket";
import { badRequest, notFound } from "../utils/errors";
import { conversationParamSchema, conversationStatusSchema, sendMessageSchema } from "../validators";

const router = Router();
router.use(requireAuth);

const asUser = (req: Parameters<typeof requireAuth>[0]) => (req as AuthedRequest).user;

/** Conversations: admins see all, users see their own. */
router.get(
  "/conversations",
  asyncHandler(async (req, res) => {
    const user = asUser(req);
    const rows = user.role === "ADMIN" ? await listAllConversations() : await listMyConversations(user.id);
    res.json(rows);
  })
);

/** Users get (or reuse) their open conversation. */
router.post(
  "/conversations",
  asyncHandler(async (req, res) => {
    const user = asUser(req);
    if (user.role === "ADMIN") throw badRequest("Admins do not have a support conversation");
    res.status(201).json(await getOrCreateConversation(user.id));
  })
);

/** Message history for one conversation. */
router.get(
  "/conversations/:conversationId/messages",
  validateParams(conversationParamSchema),
  asyncHandler(async (req, res) => {
    const user = asUser(req);
    const { conversationId } = req.params as { conversationId: string };
    res.json(await listMessages(conversationId, user.id, user.role));
  })
);

/** Send a message (persists + notifies the other side via socket). */
router.post(
  "/conversations/:conversationId/messages",
  validateParams(conversationParamSchema),
  validateBody(sendMessageSchema),
  asyncHandler(async (req, res) => {
    const user = asUser(req);
    const { conversationId } = req.params as { conversationId: string };

    const conversation = await prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { userId: true },
    });
    if (!conversation) throw notFound("Conversation not found");

    const message = await sendMessage(conversationId, { id: user.id, role: user.role, name: user.name }, req.body.body);

    // Real-time delivery: user messages ping admins, admin replies ping the user.
    const payload = { conversationId, message };
    if (conversation.userId === user.id) emitToAdmins("chat:message", payload);
    else emitToUser(conversation.userId, "chat:message", payload);

    res.status(201).json(message);
  })
);

/** Mark a conversation read on the reader's side. */
router.post(
  "/conversations/:conversationId/read",
  validateParams(conversationParamSchema),
  asyncHandler(async (req, res) => {
    const user = asUser(req);
    const { conversationId } = req.params as { conversationId: string };
    await markConversationRead(conversationId, { id: user.id, role: user.role });
    res.json({ ok: true });
  })
);

/** Open/close a conversation. */
router.post(
  "/conversations/:conversationId/status",
  validateParams(conversationParamSchema),
  validateBody(conversationStatusSchema),
  asyncHandler(async (req, res) => {
    const user = asUser(req);
    const { conversationId } = req.params as { conversationId: string };
    await setConversationStatus(conversationId, req.body.status, { id: user.id, role: user.role });
    emitToAdmins("chat:updated", { conversationId });
    res.json({ ok: true });
  })
);

export default router;
