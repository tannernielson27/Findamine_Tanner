"use client";

import { useEffect, useRef, useState } from "react";
import { Flag, MessageSquare, Quote, Sparkles } from "lucide-react";
import { QUICK_PINGS } from "@/lib/social/quick-pings";
import type { BoardScopeType, FlagReasonCategory } from "@/lib/social/boards";
import { socialErrorMessage } from "@/lib/social/friends";

interface BoardPost {
  id: string;
  message: string;
  message_type: "text" | "quick_ping" | "quote";
  is_famous_quote?: boolean;
  created_at: string;
  user_id: string;
  users: {
    id: string;
    display_name: string | null;
  } | null;
}

interface CommunityBoardProps {
  scopeType: BoardScopeType;
  huntId?: string;
  findId?: string;
  title?: string;
}

const FLAG_REASONS: readonly { key: FlagReasonCategory; label: string }[] = [
  { key: "harassment", label: "Unkind or harassing" },
  { key: "profanity", label: "Swearing or inappropriate language" },
  { key: "spoiler", label: "Spoils a clue answer" },
  { key: "unsafe_stop", label: "Stop is unsafe or inaccessible (alerts creator & admin)" },
  { key: "other", label: "Other concern" },
];

export default function CommunityBoard({
  scopeType,
  huntId,
  findId,
  title = "Community Board",
}: CommunityBoardProps) {
  const [posts, setPosts] = useState<BoardPost[]>([]);
  const [canSendText, setCanSendText] = useState(true);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState("");
  const [isFamousQuote, setIsFamousQuote] = useState(false);
  const [sending, setSending] = useState(false);
  const [coachWarning, setCoachWarning] = useState<{
    prompt: string;
    alternatives: string[];
    draft: string;
  } | null>(null);
  const [flaggingPostId, setFlaggingPostId] = useState<string | null>(null);
  const [flagReason, setFlagReason] = useState<FlagReasonCategory>("harassment");
  const [flagDetail, setFlagDetail] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function load() {
      const qs = new URLSearchParams({ scope: scopeType });
      if (huntId) qs.set("hunt_id", huntId);
      if (findId) qs.set("find_id", findId);
      const res = await fetch(`/api/v1/boards?${qs.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setPosts(data.posts || []);
        setCanSendText(data.can_send_text !== false);
      }
      setLoading(false);
    }
    load();
  }, [scopeType, huntId, findId]);

  const submitPost = async (text: string, confirmCoach = false) => {
    setSending(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await fetch("/api/v1/boards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope_type: scopeType,
          hunt_id: huntId,
          find_id: findId,
          message_type: isFamousQuote ? "quote" : "text",
          is_famous_quote: isFamousQuote,
          message: text,
          confirm_coach: confirmCoach,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.status === "coach") {
        setCoachWarning({
          prompt: data.prompt,
          alternatives: data.alternatives || [],
          draft: text,
        });
      } else if (res.ok && data.post) {
        setPosts((prev) => [...prev, data.post]);
        setInput("");
        setIsFamousQuote(false);
        setCoachWarning(null);
        setStatusMsg("Posted to board.");
      } else {
        setErrorMsg(socialErrorMessage(res.status, data.error, "Couldn't post right now."));
      }
    } catch {
      setErrorMsg("Couldn't post right now.");
    } finally {
      setSending(false);
    }
  };

  const sendQuickPing = async (quickPingKey: string) => {
    setSending(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await fetch("/api/v1/boards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope_type: scopeType,
          hunt_id: huntId,
          find_id: findId,
          message_type: "quick_ping",
          quick_ping_key: quickPingKey,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.post) {
        setPosts((prev) => [...prev, data.post]);
        setStatusMsg("Quick-Ping posted.");
      } else {
        setErrorMsg(socialErrorMessage(res.status, data.error, "Couldn't send Quick-Ping."));
      }
    } catch {
      setErrorMsg("Couldn't send Quick-Ping.");
    } finally {
      setSending(false);
    }
  };

  const submitFlag = async (postId: string) => {
    setErrorMsg("");
    setStatusMsg("");
    try {
      const res = await fetch(`/api/v1/boards/${postId}/flag`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason_category: flagReason,
          reason_detail: flagDetail.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (data.decision === "rejected" || data.decision === "escalated") {
          setPosts((prev) => prev.filter((p) => p.id !== postId));
        }
        setFlaggingPostId(null);
        setFlagDetail("");
        setStatusMsg(data.rationale || "Thank you—your flag was reviewed.");
      } else {
        setErrorMsg(socialErrorMessage(res.status, data.error, "Couldn't submit flag."));
      }
    } catch {
      setErrorMsg("Couldn't submit flag.");
    }
  };

  return (
    <section className="rounded-xl border border-gray-200 bg-white text-gray-900">
      <header className="flex items-center gap-2 border-b border-gray-200 px-4 py-3">
        <MessageSquare className="h-4 w-4 text-sky-700" aria-hidden="true" />
        <h3 className="text-sm font-semibold text-gray-900">{title}</h3>
      </header>

      <div
        ref={listRef}
        role="log"
        aria-live="polite"
        aria-label={title}
        className="max-h-80 overflow-y-auto p-4 space-y-3"
      >
        {loading ? (
          <p className="text-sm text-gray-700">Loading board...</p>
        ) : posts.length === 0 ? (
          <p className="text-sm text-gray-700">No posts yet. Share a memory or Quick-Ping!</p>
        ) : (
          posts.map((post) => (
            <div
              key={post.id}
              className={`rounded-lg border p-3 ${
                post.is_famous_quote
                  ? "border-amber-300 bg-amber-50"
                  : post.message_type === "quick_ping"
                    ? "border-emerald-300 bg-emerald-50"
                    : "border-gray-200 bg-gray-50"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-gray-800">
                  {post.users?.display_name || "Explorer"}
                </span>
                {post.is_famous_quote && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-950">
                    <Quote className="h-3 w-3" aria-hidden="true" />
                    Famous Quote
                  </span>
                )}
              </div>
              <p className="mt-1 text-sm text-gray-900">{post.message}</p>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <span className="text-xs text-gray-700">
                  {new Date(post.created_at).toLocaleDateString()}
                </span>
                <button
                  type="button"
                  onClick={() => setFlaggingPostId(flaggingPostId === post.id ? null : post.id)}
                  className="inline-flex min-h-11 items-center gap-1 rounded px-2 text-xs font-medium text-gray-700 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600"
                >
                  <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                  Flag
                </button>
              </div>

              {flaggingPostId === post.id && (
                <div className="mt-2 space-y-2 rounded-md border border-gray-300 bg-white p-3">
                  <label className="block text-xs font-medium text-gray-900">
                    Why are you flagging this post?
                    <select
                      value={flagReason}
                      onChange={(e) => setFlagReason(e.target.value as FlagReasonCategory)}
                      className="mt-1 block min-h-11 w-full rounded border border-gray-300 bg-white px-2.5 py-2 text-base text-gray-900"
                    >
                      {FLAG_REASONS.map((r) => (
                        <option key={r.key} value={r.key}>
                          {r.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <input
                    value={flagDetail}
                    onChange={(e) => setFlagDetail(e.target.value.slice(0, 300))}
                    placeholder="Optional details for our moderator..."
                    aria-label="Flag reason details"
                    className="min-h-11 w-full rounded border border-gray-300 px-3 py-2 text-base text-gray-900"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => submitFlag(post.id)}
                      className="min-h-11 rounded bg-red-700 px-3 py-2 text-sm font-medium text-white hover:bg-red-800"
                    >
                      Submit Flag
                    </button>
                    <button
                      type="button"
                      onClick={() => setFlaggingPostId(null)}
                      className="min-h-11 rounded border border-gray-300 px-3 py-2 text-sm text-gray-800"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {coachWarning && (
        <div className="border-t border-amber-300 bg-amber-50 p-3 space-y-2">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-950">
            <Sparkles className="h-4 w-4 text-amber-800" aria-hidden="true" />
            Friendly Heads-Up: {coachWarning.prompt}
          </p>
          <div className="space-y-1.5">
            {coachWarning.alternatives.map((alt) => (
              <button
                key={alt}
                type="button"
                onClick={() => submitPost(alt, true)}
                className="block min-h-11 w-full rounded border border-amber-300 bg-white px-3 py-2 text-left text-sm text-gray-900 hover:bg-amber-100"
              >
                Use: &ldquo;{alt}&rdquo;
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => submitPost(coachWarning.draft, true)}
            className="min-h-11 rounded px-2 text-sm text-gray-800 underline"
          >
            Post original anyway
          </button>
        </div>
      )}

      {/* Quick-Pings */}
      <div className="border-t border-gray-200 bg-gray-50 px-3 py-2.5">
        <div className="flex flex-wrap gap-2">
          {QUICK_PINGS.slice(0, 4).map((ping) => (
            <button
              key={ping.key}
              type="button"
              disabled={sending}
              onClick={() => sendQuickPing(ping.key)}
              className="inline-flex min-h-11 items-center rounded-full border border-gray-300 bg-white px-3 py-2 text-sm font-medium text-gray-900 hover:bg-sky-50"
            >
              <span aria-hidden="true" className="mr-1.5">
                {ping.emoji}
              </span>
              {ping.label}
            </button>
          ))}
        </div>
      </div>

      {canSendText ? (
        <div className="border-t border-gray-200 p-3 space-y-2">
          <div className="flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value.slice(0, 400))}
              placeholder="Share a memory, quote, or tip..."
              aria-label="Board post"
              className="min-h-11 flex-1 rounded-md border border-gray-300 px-3 py-2 text-base text-gray-900"
            />
            <button
              type="button"
              disabled={!input.trim() || sending}
              onClick={() => submitPost(input.trim(), false)}
              className="min-h-11 rounded-md bg-sky-700 px-4 py-2 text-sm font-medium text-white hover:bg-sky-800 disabled:opacity-50"
            >
              Post
            </button>
          </div>
          <label className="inline-flex min-h-11 items-center gap-2 text-xs text-gray-800">
            <input
              type="checkbox"
              checked={isFamousQuote}
              onChange={(e) => setIsFamousQuote(e.target.checked)}
              className="h-4 w-4 rounded border-gray-300"
            />
            Tag as a &ldquo;Famous Quote&rdquo; from this hunt
          </label>
        </div>
      ) : (
        <p className="border-t border-gray-200 px-3 py-2.5 text-xs text-gray-700">
          Under-13 explorers share safely using Quick-Pings.
        </p>
      )}

      <p role="status" aria-live="polite" className={statusMsg ? "px-3 pb-2 text-xs text-gray-800" : "sr-only"}>
        {statusMsg}
      </p>
      {errorMsg && (
        <p role="alert" className="px-3 pb-2 text-xs font-medium text-red-700">
          {errorMsg}
        </p>
      )}
    </section>
  );
}
