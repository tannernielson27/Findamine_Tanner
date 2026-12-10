"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import Link from "next/link";
import { Flag, Handshake, Pencil, RotateCcw, Sparkles, Undo2 } from "lucide-react";
import ReportDialog, { type ReportOutcome } from "@/components/moderation/report-dialog";
import { socialErrorMessage } from "@/lib/social/friends";
import {
  PRESET_REACTIONS,
  QUICK_PINGS,
  TEAM_PLAY_PACT_ITEMS,
  type MessageReactionsMap,
  type ReactionKey,
  type TeamMessageType,
} from "@/lib/social/quick-pings";
import { RESET_CHIPS, type CoachCategory } from "@/lib/social/teammate-coach";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { canViewField } from "@/lib/utils/privacy";

interface ChatMessage {
  id: string;
  message: string;
  message_type?: TeamMessageType;
  quick_ping_key?: string | null;
  clue_index?: number | null;
  edited_at?: string | null;
  retracted_at?: string | null;
  created_at: string;
  user_id: string;
  users: {
    id: string;
    display_name: string | null;
    avatar_url: string | null;
    profile_visibility?: Record<string, string>;
  } | null;
}

interface CoachState {
  originalDraft: string;
  category?: CoachCategory;
  prompt: string;
  alternatives: string[];
}

interface TeamChatProps {
  teamId: string;
  currentUserId: string;
}

export default function TeamChat({ teamId, currentUserId }: TeamChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reactions, setReactions] = useState<MessageReactionsMap>({});
  const [pactAccepted, setPactAccepted] = useState(true);
  const [canSendText, setCanSendText] = useState(true);
  const [acceptingPact, setAcceptingPact] = useState(false);
  const [clueIndex, setClueIndex] = useState<string>("");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sendError, setSendError] = useState("");
  const [notice, setNotice] = useState("");
  const [reporting, setReporting] = useState<ChatMessage | null>(null);
  const [coach, setCoach] = useState<CoachState | null>(null);
  const [coachEditedFrom, setCoachEditedFrom] = useState<CoachCategory | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");
  const [resetMenuMsgId, setResetMenuMsgId] = useState<string | null>(null);
  const hiddenRef = useRef<Set<string>>(new Set());
  const canSendTextRef = useRef(true);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    canSendTextRef.current = canSendText;
  }, [canSendText]);

  useEffect(() => {
    async function load() {
      const res = await fetch(`/api/v1/teams/${teamId}/chat`);
      if (res.ok) {
        const data = await res.json();
        hiddenRef.current = new Set<string>(data.hidden_user_ids || []);
        setMessages(data.messages || []);
        setReactions(data.reactions || {});
        setPactAccepted(Boolean(data.pact_accepted));
        setCanSendText(data.can_send_text !== false);
      }
      setLoading(false);
    }
    load();
  }, [teamId]);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    const channel = supabase
      .channel(`team-chat-${teamId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "team_messages",
          filter: `team_id=eq.${teamId}`,
        },
        async (payload) => {
          const { data } = await supabase
            .from("team_messages")
            .select("*, users(id, display_name, avatar_url, profile_visibility)")
            .eq("id", payload.new.id)
            .single();
          if (!data || hiddenRef.current.has(data.user_id)) return;
          if (!canSendTextRef.current && data.message_type === "text") return;
          setMessages((prev) => {
            if (prev.some((m) => m.id === data.id)) return prev;
            return [...prev, data];
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [teamId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const parsedClue = clueIndex ? Number(clueIndex) : null;

  const handleAcceptPact = async () => {
    if (acceptingPact) return;
    setAcceptingPact(true);
    try {
      const res = await fetch(`/api/v1/teams/${teamId}/pact`, { method: "POST" });
      if (res.ok) {
        setPactAccepted(true);
      }
    } finally {
      setAcceptingPact(false);
    }
  };

  const postTextMessage = async (
    text: string,
    coachMeta?: { outcome: "accepted_rewrite" | "self_edited" | "sent_anyway"; category?: CoachCategory }
  ) => {
    setSending(true);
    setSendError("");
    const fallback = "Your message didn't send. Try again.";

    try {
      const res = await fetch(`/api/v1/teams/${teamId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message_type: "text",
          message: text,
          clue_index: parsedClue,
          coach_outcome: coachMeta?.outcome,
          coach_category: coachMeta?.category,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.message) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === data.message.id)) return prev;
          return [...prev, data.message];
        });
        setInput("");
        setCoach(null);
        setCoachEditedFrom(null);
      } else {
        setSendError(socialErrorMessage(res.status, data.error, fallback));
      }
    } catch {
      setSendError(fallback);
    }
    setSending(false);
  };

  const handleSend = async () => {
    const trimmed = input.trim();
    if (!canSendText || !trimmed || sending) return;
    setSending(true);
    setSendError("");

    try {
      const checkRes = await fetch(`/api/v1/teams/${teamId}/chat/coach-check`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmed }),
      });
      const checkData = await checkRes.json().catch(() => ({}));

      if (!checkRes.ok) {
        setSendError(
          socialErrorMessage(checkRes.status, checkData.error, "Your message didn't send. Try again.")
        );
        setSending(false);
        return;
      }

      if (checkData.status === "coach" && Array.isArray(checkData.alternatives)) {
        setCoach({
          originalDraft: trimmed,
          category: checkData.category,
          prompt: checkData.prompt || "Want to try a friendlier phrasing?",
          alternatives: checkData.alternatives,
        });
        setSending(false);
        return;
      }
    } catch {
      // Fall through to normal send if coach-check fails transiently
    }

    await postTextMessage(
      trimmed,
      coachEditedFrom ? { outcome: "self_edited", category: coachEditedFrom } : undefined
    );
  };

  const handleQuickPing = async (quickPingKey: string) => {
    if (sending) return;
    setSending(true);
    setSendError("");
    const fallback = "Your quick-ping didn't send. Try again.";

    try {
      const res = await fetch(`/api/v1/teams/${teamId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message_type: "quick_ping",
          quick_ping_key: quickPingKey,
          clue_index: parsedClue,
        }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.message) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === data.message.id)) return prev;
          return [...prev, data.message];
        });
      } else {
        setSendError(socialErrorMessage(res.status, data.error, fallback));
      }
    } catch {
      setSendError(fallback);
    }
    setSending(false);
  };

  const handleToggleReaction = async (messageId: string, reactionKey: ReactionKey) => {
    const res = await fetch(`/api/v1/teams/${teamId}/chat/${messageId}/react`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reaction_key: reactionKey }),
    });
    if (res.ok) {
      const data = await res.json();
      setReactions((prev) => ({
        ...prev,
        [messageId]: data.reactions || {},
      }));
    }
  };

  const handleSaveEdit = async (messageId: string) => {
    const trimmed = editDraft.trim();
    if (!trimmed) return;
    const res = await fetch(`/api/v1/teams/${teamId}/chat/${messageId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "edit", message: trimmed }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.message) {
      setMessages((prev) => prev.map((m) => (m.id === messageId ? data.message : m)));
      setEditingMsgId(null);
      setEditDraft("");
      setNotice("Message updated.");
    } else {
      setSendError(socialErrorMessage(res.status, data.error, "Couldn't update that message."));
    }
  };

  const handleRetract = async (messageId: string) => {
    const res = await fetch(`/api/v1/teams/${teamId}/chat/${messageId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "retract" }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.message) {
      setMessages((prev) => prev.map((m) => (m.id === messageId ? data.message : m)));
      setResetMenuMsgId(null);
      setNotice("Message taken back.");
    }
  };

  const handleSendReset = async (messageId: string, resetKey: string) => {
    const res = await fetch(`/api/v1/teams/${teamId}/chat/${messageId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset", reset_key: resetKey }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.message) {
      setMessages((prev) => [...prev, data.message]);
      setResetMenuMsgId(null);
    }
  };

  const handleCheckTone = async (messageId: string) => {
    const res = await fetch(`/api/v1/teams/${teamId}/chat/${messageId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "check_tone" }),
    });
    if (res.ok) {
      setNotice("Thanks for speaking up kindly. You can also send a team Quick-Ping to reset the vibe.");
    }
  };

  const closeReport = useCallback(() => setReporting(null), []);

  const handleReported = (msg: ChatMessage, outcome: ReportOutcome) => {
    if (outcome.blocked) hiddenRef.current = new Set([...hiddenRef.current, msg.user_id]);
    setMessages((prev) =>
      prev.filter((m) => m.id !== msg.id && !(outcome.blocked && m.user_id === msg.user_id))
    );
    setReporting(null);
    setNotice(
      outcome.blocked
        ? "Thanks. A moderator will review it, and you won't see that player's messages anymore."
        : "Thanks. The message is hidden and a moderator will review it."
    );
  };

  return (
    <div className="flex flex-col rounded-lg border border-gray-200 bg-white">
      {!loading && !pactAccepted && (
        <div className="border-b border-sky-200 bg-sky-50 px-4 py-3">
          <div className="flex items-start gap-2.5">
            <Handshake className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" aria-hidden="true" />
            <div className="flex-1">
              <p className="text-xs font-semibold text-sky-900">Team Play Pact</p>
              <ul className="mt-1 space-y-0.5 text-xs text-sky-800">
                {TEAM_PLAY_PACT_ITEMS.map((item, idx) => (
                  <li key={idx}>
                    {idx + 1}. {item}
                  </li>
                ))}
              </ul>
            </div>
            <button
              type="button"
              onClick={handleAcceptPact}
              disabled={acceptingPact}
              className="shrink-0 rounded-md bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-700 disabled:opacity-50"
            >
              {acceptingPact ? "Saving..." : "I'm in!"}
            </button>
          </div>
        </div>
      )}

      {/* Messages area */}
      <div className="h-[340px] overflow-y-auto p-4 space-y-3">
        {loading ? (
          <div className="fm-shimmer space-y-2">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="h-8 bg-gray-100 rounded w-3/4" />
            ))}
          </div>
        ) : messages.length === 0 ? (
          <p className="text-sm text-gray-500 text-center py-8">
            No messages yet. Tap a Quick-Ping below to check in with your team!
          </p>
        ) : (
          messages.map((msg) => {
            const isMe = msg.user_id === currentUserId;
            const isQuickPing = msg.message_type === "quick_ping";
            const isReset = msg.message_type === "repair_reset";
            const isRetracted = Boolean(msg.retracted_at);
            const msgReactions = reactions[msg.id] || {};
            return (
              <div key={msg.id} className={`flex ${isMe ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[85%] rounded-lg px-3 py-2 ${
                    isReset
                      ? "border border-amber-200 bg-amber-50 text-amber-950"
                      : isQuickPing
                        ? "border border-emerald-200 bg-emerald-50 text-emerald-950"
                        : isMe
                          ? "bg-sky-100 text-sky-900"
                          : "bg-gray-100 text-gray-900"
                  }`}
                >
                  {!isMe && (
                    <p className="text-xs font-medium text-gray-500 mb-0.5">
                      {msg.users?.id &&
                      msg.users.display_name &&
                      canViewField(msg.users.profile_visibility, "team", "display_name") ? (
                        <Link href={`/profile/${msg.users.id}`} className="hover:underline">
                          {msg.users.display_name}
                        </Link>
                      ) : (
                        "Explorer"
                      )}
                    </p>
                  )}

                  {editingMsgId === msg.id ? (
                    <div className="space-y-1.5">
                      <input
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value.slice(0, 280))}
                        className="w-full rounded border border-sky-300 bg-white px-2 py-1 text-sm text-gray-900"
                        aria-label="Edit message"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(msg.id)}
                          className="rounded bg-sky-600 px-2 py-1 text-xs font-medium text-white hover:bg-sky-700"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingMsgId(null)}
                          className="rounded border border-gray-300 bg-white px-2 py-1 text-xs text-gray-700"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className={`text-sm ${isRetracted ? "italic text-gray-500" : ""}`}>
                      {msg.message}
                      {msg.edited_at && !isRetracted && (
                        <span className="ml-1.5 text-[10px] text-gray-500">(edited)</span>
                      )}
                    </p>
                  )}

                  {!isRetracted && (
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      {PRESET_REACTIONS.map((reaction) => {
                        const info = msgReactions[reaction.key];
                        const count = info?.count ?? 0;
                        const active = Boolean(info?.reacted_by_me);
                        return (
                          <button
                            key={reaction.key}
                            type="button"
                            onClick={() => handleToggleReaction(msg.id, reaction.key)}
                            aria-label={`${reaction.label} reaction (${count})`}
                            aria-pressed={active}
                            className={`inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[11px] transition-colors ${
                              active
                                ? "bg-sky-600 text-white"
                                : count > 0
                                  ? "bg-white/80 text-gray-700 border border-gray-200 hover:bg-gray-50"
                                  : "text-gray-400 hover:bg-white/70 hover:text-gray-700"
                            }`}
                          >
                            <span>{reaction.emoji}</span>
                            {count > 0 && <span>{count}</span>}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  <div className="mt-0.5 flex flex-wrap items-center gap-2">
                    <p className="text-[10px] text-gray-500">
                      {new Date(msg.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </p>
                    {isMe && !isQuickPing && !isReset && !isRetracted && canSendText && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMsgId(msg.id);
                            setEditDraft(msg.message);
                          }}
                          className="inline-flex items-center gap-0.5 text-[10px] font-medium text-sky-800 hover:underline"
                        >
                          <Pencil className="h-2.5 w-2.5" aria-hidden="true" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRetract(msg.id)}
                          className="inline-flex items-center gap-0.5 text-[10px] font-medium text-gray-600 hover:underline"
                        >
                          <Undo2 className="h-2.5 w-2.5" aria-hidden="true" />
                          Take back
                        </button>
                        <button
                          type="button"
                          onClick={() => setResetMenuMsgId(resetMenuMsgId === msg.id ? null : msg.id)}
                          className="inline-flex items-center gap-0.5 text-[10px] font-medium text-amber-800 hover:underline"
                        >
                          <RotateCcw className="h-2.5 w-2.5" aria-hidden="true" />
                          Reset
                        </button>
                      </>
                    )}
                    {!isMe && !isQuickPing && !isReset && !isRetracted && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleCheckTone(msg.id)}
                          className="text-[10px] font-medium text-amber-800 hover:underline"
                        >
                          Check tone
                        </button>
                        <button
                          type="button"
                          onClick={() => setReporting(msg)}
                          aria-label="Report this message"
                          className="-my-2 inline-flex min-h-8 items-center gap-1 rounded px-1 text-[10px] font-medium text-gray-500 transition-colors hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                        >
                          <Flag className="h-3 w-3" aria-hidden="true" />
                          Report
                        </button>
                      </>
                    )}
                  </div>

                  {resetMenuMsgId === msg.id && (
                    <div className="mt-2 space-y-1 rounded-md border border-amber-200 bg-amber-50 p-2">
                      <p className="text-[11px] font-medium text-amber-900">Send a quick reset:</p>
                      <div className="flex flex-col gap-1">
                        {RESET_CHIPS.map((chip) => (
                          <button
                            key={chip.key}
                            type="button"
                            onClick={() => handleSendReset(msg.id, chip.key)}
                            className="rounded border border-amber-300 bg-white px-2 py-1 text-left text-xs text-gray-800 hover:bg-amber-100"
                          >
                            {chip.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {notice && (
        <p role="status" className="border-t border-gray-200 px-3 py-2 text-xs text-gray-600">
          {notice}
        </p>
      )}

      {/* Private Pre-Send Teammate Coach card */}
      {coach && (
        <div className="border-t border-amber-200 bg-amber-50 px-3 py-3 space-y-2">
          <div className="flex items-start gap-2">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <div className="flex-1">
              <p className="text-xs font-semibold text-amber-950">Teammate Coach (private to you)</p>
              <p className="text-xs text-amber-900">{coach.prompt}</p>
            </div>
          </div>
          <div className="space-y-1">
            {coach.alternatives.map((alt) => (
              <button
                key={alt}
                type="button"
                disabled={sending}
                onClick={() =>
                  postTextMessage(alt, { outcome: "accepted_rewrite", category: coach.category })
                }
                className="block w-full rounded-md border border-amber-300 bg-white px-2.5 py-1.5 text-left text-xs text-gray-800 hover:bg-amber-100"
              >
                Use: &ldquo;{alt}&rdquo;
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                setCoachEditedFrom(coach.category ?? null);
                setCoach(null);
              }}
              className="rounded border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              Edit my own
            </button>
            <button
              type="button"
              disabled={sending}
              onClick={() =>
                postTextMessage(coach.originalDraft, {
                  outcome: "sent_anyway",
                  category: coach.category,
                })
              }
              className="rounded px-2.5 py-1 text-xs text-gray-600 hover:underline"
            >
              Send original anyway
            </button>
          </div>
        </div>
      )}

      {/* Quick-Ping strip (all ages, including under-13 explorer accounts) */}
      <div className="border-t border-gray-200 bg-gray-50 px-3 py-2">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="text-[11px] font-medium text-gray-600">Quick-Pings</span>
          <label className="flex items-center gap-1 text-[11px] text-gray-600">
            <span>Tag clue:</span>
            <select
              value={clueIndex}
              onChange={(e) => setClueIndex(e.target.value)}
              aria-label="Tag clue number"
              className="rounded border border-gray-300 bg-white px-1.5 py-0.5 text-[11px]"
            >
              <option value="">None</option>
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => (
                <option key={n} value={String(n)}>
                  Clue #{n}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {QUICK_PINGS.map((ping) => (
            <button
              key={ping.key}
              type="button"
              disabled={sending}
              onClick={() => handleQuickPing(ping.key)}
              className={`shrink-0 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
                ping.isDeescalation
                  ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                  : "border-gray-300 bg-white text-gray-800 hover:bg-sky-50 hover:border-sky-300"
              }`}
            >
              <span className="mr-1">{ping.emoji}</span>
              {ping.label}
            </button>
          ))}
        </div>
      </div>

      {/* Free-text input area (disabled for under-13 child accounts) */}
      {canSendText ? (
        <>
          <div className="border-t border-gray-200 p-3 flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value.slice(0, 280))}
              onKeyDown={(e) => e.key === "Enter" && handleSend()}
              placeholder="Type a message..."
              aria-label="Chat message"
              className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500"
            />
            <button
              onClick={handleSend}
              disabled={!input.trim() || sending}
              className="rounded-md bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-700 disabled:opacity-50"
            >
              Send
            </button>
          </div>
          <p className="text-[10px] text-gray-500 text-right px-3 pb-1">{input.length}/280</p>
        </>
      ) : (
        <p className="border-t border-gray-200 px-3 py-2 text-xs text-gray-500">
          Quick-Pings &amp; Reactions keep team chat safe for explorers under 13.
        </p>
      )}

      {sendError && (
        <p role="alert" className="px-3 pb-2 text-xs font-medium text-red-700">
          {sendError}
        </p>
      )}

      {reporting && (
        <ReportDialog
          targetType="message"
          targetId={reporting.id}
          subjectLabel="this message"
          canBlock={!!reporting.user_id && reporting.user_id !== currentUserId}
          onClose={closeReport}
          onReported={(outcome) => handleReported(reporting, outcome)}
        />
      )}
    </div>
  );
}
