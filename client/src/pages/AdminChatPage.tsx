import { useCallback, useEffect, useRef, useState } from "react";
import type { ConversationDTO, MessageDTO } from "@shared/types";
import { apiGet, apiPost } from "@/api/client";
import { useAuth } from "@/contexts/AuthContext";
import { useSocket } from "@/contexts/SocketContext";
import { useToast } from "@/contexts/ToastContext";
import { Badge, Card, EmptyState, LoadingBlock } from "@/components/ui";
import { PageHeader } from "@/components/AppLayout";
import { cx, formatDateTime, timeAgo } from "@/lib/format";

export function AdminChatPage() {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { toast } = useToast();
  const [conversations, setConversations] = useState<ConversationDTO[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageDTO[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  const loadConversations = useCallback(async () => {
    try {
      const rows = await apiGet<ConversationDTO[]>("/api/chat/conversations");
      setConversations(rows);
      setSelectedId((prev) => prev ?? rows[0]?.id ?? null);
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Failed to load conversations");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  const loadMessages = useCallback(async (conversationId: string) => {
    try {
      const rows = await apiGet<MessageDTO[]>(`/api/chat/conversations/${conversationId}/messages`);
      setMessages(rows);
      await apiPost(`/api/chat/conversations/${conversationId}/read`);
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? { ...c, unreadForAdmin: 0 } : c))
      );
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Failed to load messages");
    }
  }, [toast]);

  useEffect(() => {
    void loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (selectedId) void loadMessages(selectedId);
  }, [selectedId, loadMessages]);

  // Live updates.
  useEffect(() => {
    if (!socket) return;
    const onMessage = (payload: { conversationId: string; message: MessageDTO }) => {
      const { conversationId, message } = payload;
      setConversations((prev) => {
        const exists = prev.some((c) => c.id === conversationId);
        if (!exists) void loadConversations();
        return prev.map((c) =>
          c.id === conversationId
            ? { ...c, lastMessageAt: message.createdAt, lastMessagePreview: message.body, unreadForAdmin: c.id === selectedId ? 0 : c.unreadForAdmin + 1 }
            : c
        );
      });
      if (conversationId === selectedId) {
        setMessages((prev) => [...prev, message]);
        void apiPost(`/api/chat/conversations/${conversationId}/read`).catch(() => undefined);
      }
    };
    const onUpdated = (payload: { conversationId: string }) => {
      void loadConversations();
      void payload;
    };
    socket.on("chat:message", onMessage);
    socket.on("chat:updated", onUpdated);
    return () => {
      socket.off("chat:message", onMessage);
      socket.off("chat:updated", onUpdated);
    };
  }, [socket, selectedId, loadConversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const send = async () => {
    if (!selectedId || !draft.trim()) return;
    setSending(true);
    try {
      const message = await apiPost<MessageDTO>(`/api/chat/conversations/${selectedId}/messages`, { body: draft.trim() });
      setMessages((prev) => [...prev, message]);
      setDraft("");
      setConversations((prev) =>
        prev.map((c) =>
          c.id === selectedId ? { ...c, lastMessageAt: message.createdAt, lastMessagePreview: message.body } : c
        )
      );
    } catch (err) {
      toast("error", err instanceof Error ? err.message : "Send failed");
    } finally {
      setSending(false);
    }
  };

  if (loading) return <LoadingBlock label="Loading inbox…" />;

  const selected = conversations.find((c) => c.id === selectedId) ?? null;

  return (
    <>
      <PageHeader title="Chat inbox" subtitle="Support conversations from creators." />

      <div className="grid h-[calc(100vh-14rem)] grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Conversation list */}
        <Card className="flex flex-col overflow-hidden">
          <div className="border-b border-ink-100 px-4 py-3">
            <p className="text-xs font-bold uppercase tracking-wide text-ink-400">Conversations</p>
          </div>
          <div className="flex-1 overflow-y-auto">
            {conversations.length === 0 ? (
              <div className="p-4">
                <EmptyState icon="✉" title="No conversations yet" message="Creator questions will appear here in real time." />
              </div>
            ) : (
              conversations.map((c) => (
                <button
                  key={c.id}
                  onClick={() => setSelectedId(c.id)}
                  className={cx(
                    "flex w-full flex-col gap-1 border-b border-ink-50 px-4 py-3 text-left transition-colors",
                    selectedId === c.id ? "bg-brand-50" : "hover:bg-ink-50"
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-ink-800">{c.userName}</span>
                    <span className="shrink-0 text-[11px] text-ink-400">{timeAgo(c.lastMessageAt)}</span>
                  </div>
                  <p className="truncate text-xs text-ink-500">{c.lastMessagePreview ?? "No messages yet"}</p>
                  <div className="flex items-center gap-2">
                    <Badge tone={c.status === "OPEN" ? "green" : "slate"}>{c.status}</Badge>
                    {c.unreadForAdmin > 0 && (
                      <span className="rounded-full bg-brand-600 px-1.5 text-[10px] font-bold text-white">{c.unreadForAdmin}</span>
                    )}
                  </div>
                </button>
              ))
            )}
          </div>
        </Card>

        {/* Thread */}
        <Card className="flex flex-col overflow-hidden lg:col-span-2">
          {selected ? (
            <>
              <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
                <div>
                  <p className="text-sm font-bold text-ink-900">{selected.userName}</p>
                  <p className="text-xs text-ink-500">{selected.userEmail}</p>
                </div>
                <Badge tone={selected.status === "OPEN" ? "green" : "slate"}>{selected.status}</Badge>
              </div>

              <div className="flex-1 space-y-3 overflow-y-auto bg-ink-50/40 p-4">
                {messages.length === 0 && (
                  <p className="pt-10 text-center text-sm text-ink-400">No messages yet — say hello 👋</p>
                )}
                {messages.map((m) => {
                  const mine = m.senderId === user?.id;
                  return (
                    <div key={m.id} className={cx("flex", mine ? "justify-end" : "justify-start")}>
                      <div
                        className={cx(
                          "max-w-[75%] rounded-2xl px-4 py-2.5 text-sm shadow-sm",
                          mine ? "rounded-br-md bg-brand-600 text-white" : "rounded-bl-md border border-ink-200 bg-white text-ink-800"
                        )}
                      >
                        <p className="whitespace-pre-wrap break-words leading-relaxed">{m.body}</p>
                        <p className={cx("mt-1 text-[10px]", mine ? "text-brand-200" : "text-ink-400")}>
                          {formatDateTime(m.createdAt)}
                        </p>
                      </div>
                    </div>
                  );
                })}
                <div ref={bottomRef} />
              </div>

              <div className="border-t border-ink-100 p-3">
                <div className="flex items-end gap-2">
                  <textarea
                    className="input min-h-[48px] resize-none"
                    placeholder="Type a reply… (Enter to send, Shift+Enter for newline)"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void send();
                      }
                    }}
                  />
                  <button className="btn-primary shrink-0" disabled={sending || !draft.trim()} onClick={() => void send()}>
                    {sending ? "…" : "Send"}
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center p-6">
              <EmptyState icon="✉" title="Select a conversation" message="Choose a thread on the left to start replying." />
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
