import { useCallback, useEffect, useRef, useState } from "react";
import type { ConversationDTO, MessageDTO } from "@shared/types";
import { apiGet, apiPost } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { useSocket } from "@/contexts/SocketContext";
import { useToast } from "@/contexts/ToastContext";
import { cx, formatDateTime, timeAgo } from "@/lib/format";

export function ChatWidget() {
  const { user } = useAuth();
  const { socket, connected } = useSocket();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [conversation, setConversation] = useState<ConversationDTO | null>(null);
  const [messages, setMessages] = useState<MessageDTO[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Track unread messages arriving while the widget is closed.
  useEffect(() => {
    if (!socket) return;
    const onMessage = (payload: { conversationId: string; message: MessageDTO }) => {
      setConversation((prev) => {
        if (!prev) return prev;
        if (prev.id !== payload.conversationId) return prev;
        if (!open) setUnread((u) => u + 1);
        else setMessages((msgs) => [...msgs, payload.message]);
        return prev;
      });
    };
    socket.on("chat:message", onMessage);
    return () => {
      socket.off("chat:message", onMessage);
    };
  }, [socket, open]);

  const openChat = async () => {
    setOpen(true);
    setUnread(0);
    setLoading(true);
    try {
      const conv = await apiPost<ConversationDTO>("/api/chat/conversations");
      setConversation(conv);
      const msgs = await apiGet<MessageDTO[]>(`/api/chat/conversations/${conv.id}/messages`);
      setMessages(msgs);
      await apiPost(`/api/chat/conversations/${conv.id}/read`).catch(() => undefined);
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Could not open chat");
    } finally {
      setLoading(false);
    }
  };

  const closeChat = () => {
    setOpen(false);
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, open]);

  const send = useCallback(async () => {
    if (!conversation || !draft.trim() || sending) return;
    setSending(true);
    try {
      const message = await apiPost<MessageDTO>(`/api/chat/conversations/${conversation.id}/messages`, { body: draft.trim() });
      setMessages((prev) => [...prev, message]);
      setDraft("");
      setConversation((prev) => (prev ? { ...prev, lastMessageAt: message.createdAt, lastMessagePreview: message.body } : prev));
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Send failed");
    } finally {
      setSending(false);
    }
  }, [conversation, draft, sending, toast]);

  return (
    <>
      {/* Unread badge on the launcher */}
      {unread > 0 && (
        <span className="pointer-events-none fixed bottom-[5.25rem] right-6 z-40 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1.5 text-[11px] font-bold text-white shadow-lg">
          {unread}
        </span>
      )}

      {/* Launcher button */}
      <button
        onClick={() => (open ? closeChat() : void openChat())}
        className="fixed bottom-6 right-6 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-brand-600 text-white shadow-modal transition-all hover:scale-105 hover:bg-brand-700"
        aria-label="Support chat"
      >
        {open ? (
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
          </svg>
        )}
      </button>

      {/* Panel */}
      {open && (
        <div className="fixed bottom-24 right-6 z-40 flex h-[32rem] w-80 flex-col overflow-hidden rounded-2xl bg-white shadow-modal animate-scale-in sm:w-96">
          <div className="flex items-center justify-between bg-ink-900 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">S</div>
              <div className="leading-tight">
                <p className="text-sm font-bold text-white">Support</p>
                <p className="flex items-center gap-1 text-[11px] text-ink-400">
                  <span className={cx("h-1.5 w-1.5 rounded-full", connected ? "bg-emerald-400" : "bg-amber-400")} />
                  {connected ? "Online" : "Connecting…"}
                </p>
              </div>
            </div>
            <button className="text-ink-400 transition-colors hover:text-white" onClick={closeChat} aria-label="Close chat">
              ✕
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto bg-ink-50/50 p-4">
            {loading ? (
              <p className="pt-16 text-center text-sm text-ink-400">Loading…</p>
            ) : messages.length === 0 ? (
              <p className="pt-16 text-center text-sm text-ink-400">
                👋 Hi {user?.name?.split(" ")[0]}! Ask us anything about your dashboard or platforms.
              </p>
            ) : (
              messages.map((m) => {
                const mine = m.senderId === user?.id;
                return (
                  <div key={m.id} className={cx("flex", mine ? "justify-end" : "justify-start")}>
                    <div
                      className={cx(
                        "max-w-[80%] rounded-2xl px-3.5 py-2 text-sm shadow-sm",
                        mine ? "rounded-br-md bg-brand-600 text-white" : "rounded-bl-md border border-ink-200 bg-white text-ink-800"
                      )}
                    >
                      <p className="whitespace-pre-wrap break-words leading-relaxed">{m.body}</p>
                      <p className={cx("mt-1 text-[10px]", mine ? "text-brand-200" : "text-ink-400")}>
                        {formatDateTime(m.createdAt)}
                        {m.readAt && mine && <span className="ml-1">· read</span>}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
            <div ref={bottomRef} />
          </div>

          <div className="border-t border-ink-100 p-3">
            <div className="flex items-end gap-2">
              <textarea
                className="input min-h-[44px] resize-none"
                placeholder={conversation ? "Write a message…" : "Opening chat…"}
                disabled={!conversation}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void send();
                  }
                }}
              />
              <button
                className="btn-primary shrink-0 !px-3.5"
                disabled={!conversation || sending || !draft.trim()}
                onClick={() => void send()}
                aria-label="Send message"
              >
                {sending ? "…" : "➤"}
              </button>
            </div>
            {conversation && conversation.lastMessageAt && (
              <p className="mt-1.5 text-center text-[10px] text-ink-400">
                Last activity {timeAgo(conversation.lastMessageAt)}
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
