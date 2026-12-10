import type { ServiceClient } from "@/app/api/v1/teams/team-rules";
import { logger } from "@/lib/utils/logger";

export type TeamMessageType = "text" | "quick_ping" | "system_event" | "repair_reset";

export interface QuickPingSpec {
  key: string;
  label: string;
  emoji: string;
  /** Optional template when a clue/stop number is attached. */
  clueTemplate?: (clueIndex: number) => string;
  /** True for bystander de-escalation / team-reset chips. */
  isDeescalation?: boolean;
}

export const QUICK_PINGS: readonly QuickPingSpec[] = [
  {
    key: "heading_to_clue",
    label: "Heading to next clue",
    emoji: "🧭",
    clueTemplate: (n) => `Heading to Clue #${n}`,
  },
  {
    key: "found_something",
    label: "Found something!",
    emoji: "✨",
    clueTemplate: (n) => `Found something at Clue #${n}!`,
  },
  {
    key: "need_hint",
    label: "Need a hint here",
    emoji: "💡",
    clueTemplate: (n) => `Need a hint on Clue #${n}`,
  },
  {
    key: "wait_up",
    label: "Wait up—almost there!",
    emoji: "🏃",
  },
  {
    key: "on_my_way",
    label: "On my way!",
    emoji: "👋",
  },
  {
    key: "great_job",
    label: "Nice find, team!",
    emoji: "🎉",
  },
  {
    key: "focus_next",
    label: "Let's check the next clue together!",
    emoji: "🤝",
    isDeescalation: true,
  },
  {
    key: "check_in",
    label: "Everyone doing okay?",
    emoji: "💬",
    isDeescalation: true,
  },
] as const;

export const QUICK_PING_MAP = new Map<string, QuickPingSpec>(
  QUICK_PINGS.map((p) => [p.key, p])
);

export type ReactionKey = "thumbs_up" | "celebrate" | "fire" | "eyes" | "question";

export interface ReactionSpec {
  key: ReactionKey;
  emoji: string;
  label: string;
}

export const PRESET_REACTIONS: readonly ReactionSpec[] = [
  { key: "thumbs_up", emoji: "👍", label: "Nice" },
  { key: "celebrate", emoji: "🎉", label: "Celebrate" },
  { key: "fire", emoji: "🔥", label: "Awesome" },
  { key: "eyes", emoji: "👀", label: "Looking" },
  { key: "question", emoji: "❓", label: "Need help" },
] as const;

export const REACTION_KEYS = new Set<ReactionKey>(PRESET_REACTIONS.map((r) => r.key));

export const TEAM_PLAY_PACT_VERSION = "v1";

export const TEAM_PLAY_PACT_ITEMS = [
  "Share clues and ideas—don't spoil the fun.",
  "Keep everyone in the loop and wait up when needed.",
  "Lift teammates up. If you slip up, own it and reset.",
] as const;

export interface AgeSubject {
  role?: string | null;
  effective_band?: string | null;
}

/**
 * Child accounts (under-13) cannot send or receive unmoderated free-text chat
 * (COPPA), so they coordinate using Quick-Pings, Preset Reactions, and the
 * Team Play Pact.
 */
export function isChildAccount(user: AgeSubject | null | undefined): boolean {
  if (!user) return false;
  return user.role === "child" || user.effective_band === "child";
}

export function isAllowedQuickPing(key: unknown): key is string {
  return typeof key === "string" && QUICK_PING_MAP.has(key);
}

export function isAllowedReaction(key: unknown): key is ReactionKey {
  return typeof key === "string" && REACTION_KEYS.has(key as ReactionKey);
}

/**
 * Formats a server-authoritative Quick-Ping message from the whitelist.
 * Never trusts client-supplied free text for quick_ping messages.
 */
export function formatQuickPingMessage(key: string, clueIndex?: number | null): string | null {
  const spec = QUICK_PING_MAP.get(key);
  if (!spec) return null;
  const validClue =
    typeof clueIndex === "number" && Number.isInteger(clueIndex) && clueIndex >= 1 && clueIndex <= 200
      ? clueIndex
      : null;
  if (validClue && spec.clueTemplate) {
    return `${spec.emoji} ${spec.clueTemplate(validClue)}`;
  }
  if (validClue) {
    return `${spec.emoji} ${spec.label} (Clue #${validClue})`;
  }
  return `${spec.emoji} ${spec.label}`;
}

export type SocialEventType =
  | "pact_accepted"
  | "quick_ping_sent"
  | "reaction_toggled"
  | "coach_shown"
  | "coach_accepted_rewrite"
  | "coach_self_edited"
  | "coach_sent_anyway"
  | "coach_cancelled"
  | "repair_prompted"
  | "message_edited"
  | "message_retracted"
  | "reset_chip_sent"
  | "bystander_deescalate_sent"
  | "shoutout_sent";

/**
 * Best-effort telemetry logger for social cohesion & coaching research.
 * Never throws so telemetry issues cannot interrupt gameplay.
 * Skips under-13 child accounts unless an active study enrollment exists.
 */
export async function recordSocialEvent(
  supabase: ServiceClient,
  params: {
    userId: string;
    teamId?: string | null;
    huntId?: string | null;
    eventType: SocialEventType;
    categoryTag?: string | null;
    isChildAccount?: boolean;
  }
): Promise<void> {
  try {
    if (params.isChildAccount) {
      const { data: enrolled } = await supabase
        .from("study_enrollments")
        .select("id")
        .eq("user_id", params.userId)
        .limit(1)
        .maybeSingle();
      if (!enrolled) return;
    }

    const { error } = await supabase.from("social_interaction_events").insert({
      user_id: params.userId,
      team_id: params.teamId ?? null,
      hunt_id: params.huntId ?? null,
      event_type: params.eventType,
      category_tag: params.categoryTag ?? null,
      is_child_account: Boolean(params.isChildAccount),
    });
    if (error) {
      logger.warn("social_event.insert_failed", {
        eventType: params.eventType,
        error: error.message,
      });
    }
  } catch (err) {
    logger.warn("social_event.insert_exception", {
      eventType: params.eventType,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

export interface ReactionCountSummary {
  count: number;
  reacted_by_me: boolean;
}

export type MessageReactionsMap = Record<string, Partial<Record<ReactionKey, ReactionCountSummary>>>;

/**
 * Pure aggregator that turns raw team_message_reactions rows into a per-message
 * reaction summary map for the current viewer.
 */
export function summarizeReactions(
  rows: ReadonlyArray<{ message_id: string; user_id: string; reaction_key: string }>,
  viewerId: string
): MessageReactionsMap {
  const result: MessageReactionsMap = {};
  for (const row of rows) {
    if (!isAllowedReaction(row.reaction_key)) continue;
    const msgMap = (result[row.message_id] ??= {});
    const entry = (msgMap[row.reaction_key] ??= { count: 0, reacted_by_me: false });
    entry.count += 1;
    if (row.user_id === viewerId) {
      entry.reacted_by_me = true;
    }
  }
  return result;
}
