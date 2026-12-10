import { NextRequest } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { getAuthUser, errorResponse, ApiError } from "@/lib/utils/api-auth";
import { socialLimiter } from "@/lib/utils/rate-limit";
import { filterProfileForViewer } from "@/lib/utils/privacy";
import { isActiveMember, loadTeam } from "../../team-rules";
import { assertCleanText } from "@/lib/moderation/guard";
import { getBlockSets, getReportedEntityIds, hiddenUserIds, withoutAuthors } from "@/lib/moderation/blocks";
import {
  QUICK_PING_MAP,
  TEAM_PLAY_PACT_VERSION,
  formatQuickPingMessage,
  isAllowedQuickPing,
  isChildAccount,
  recordSocialEvent,
  summarizeReactions,
} from "@/lib/social/quick-pings";
import { logger } from "@/lib/utils/logger";

interface ChatSender {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  profile_visibility?: Record<string, string>;
}

/**
 * Chat access is team-gated, so every viewer's relationship to a sender is
 * "team" (or "self"). A member who restricts display_name/avatar beyond team
 * stays hidden even inside the chat.
 */
function filterSender(sender: ChatSender | null, viewerId: string) {
  if (!sender?.id) return sender;
  const rel = sender.id === viewerId ? ("self" as const) : ("team" as const);
  return { id: sender.id, ...filterProfileForViewer(sender, rel) };
}

function parseClueIndex(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 1 || raw > 200) {
    throw new ApiError(400, "Clue number must be an integer between 1 and 200");
  }
  return raw;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const user = await getAuthUser(request);
    if (!user) throw new ApiError(401, "Not authenticated");

    const supabase = await createSupabaseServiceClient();
    const childViewer = isChildAccount(user);

    // Verify user is a CURRENT member of this team.
    if (!["admin", "researcher"].includes(user.role)) {
      if (!(await isActiveMember(supabase, id, user.id))) {
        throw new ApiError(403, "Not a member of this team");
      }
    }

    const { searchParams } = new URL(request.url);
    const limit = Math.min(parseInt(searchParams.get("limit") || "50") || 50, 200);

    let query = supabase
      .from("team_messages")
      .select("*, users(id, display_name, avatar_url, profile_visibility)")
      .eq("team_id", id)
      .neq("moderation_status", "removed")
      .order("created_at", { ascending: false })
      .limit(limit);

    // COPPA: child accounts only see structured/preset messages, never free-text chat.
    if (childViewer) {
      query = query.neq("message_type", "text");
    }

    const { data, error } = await query;

    if (error) {
      logger.error("team_chat.load_failed", { teamId: id, error: error.message });
      throw new ApiError(500, "Couldn't load the chat. Please try again.");
    }

    // Per-viewer hiding: messages from anyone the viewer blocked (or who
    // blocked them), and messages the viewer has reported.
    const rows = data || [];
    const blocks = await getBlockSets(supabase, user.id);
    const hidden = hiddenUserIds(blocks);
    const reported = await getReportedEntityIds(supabase, user.id, "message", rows.map((m) => m.id as string));
    const visible = withoutAuthors(rows, (m) => m.user_id as string, hidden).filter(
      (m) => !reported.has(m.id as string)
    );

    const visibleIds = visible.map((m) => m.id as string);
    const [{ data: reactionRows }, { data: pactRow }] = await Promise.all([
      visibleIds.length > 0
        ? supabase
            .from("team_message_reactions")
            .select("message_id, user_id, reaction_key")
            .in("message_id", visibleIds)
        : Promise.resolve({ data: [] as Array<{ message_id: string; user_id: string; reaction_key: string }> }),
      supabase
        .from("team_play_pacts")
        .select("id")
        .eq("team_id", id)
        .eq("user_id", user.id)
        .eq("pact_version", TEAM_PLAY_PACT_VERSION)
        .maybeSingle(),
    ]);

    const reactions = summarizeReactions(reactionRows || [], user.id);
    const messages = visible
      .reverse()
      .map((m) => ({ ...m, users: filterSender(m.users as ChatSender | null, user.id) }));

    return Response.json({
      messages,
      reactions,
      pact_accepted: Boolean(pactRow),
      can_send_text: !childViewer,
      hidden_user_ids: [...blocks.blocked],
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const user = await getAuthUser(request);
    if (!user) throw new ApiError(401, "Not authenticated");
    await socialLimiter.check(request, user.id);

    const body = await request.json().catch(() => null);
    const requestedType =
      body?.message_type === "quick_ping" || (body?.quick_ping_key && !body?.message)
        ? "quick_ping"
        : "text";

    const clueIndex = parseClueIndex(body?.clue_index);
    const childSender = isChildAccount(user);

    let insertMessage: string;
    let quickPingKey: string | null = null;

    if (requestedType === "quick_ping") {
      if (!isAllowedQuickPing(body?.quick_ping_key)) {
        throw new ApiError(400, "Unknown quick-ping option");
      }
      const formatted = formatQuickPingMessage(body.quick_ping_key, clueIndex);
      if (!formatted) throw new ApiError(400, "Unknown quick-ping option");
      insertMessage = formatted;
      quickPingKey = body.quick_ping_key;
    } else {
      if (childSender) {
        throw new ApiError(
          403,
          "Free-text chat is off for explorer accounts under 13. Use Quick-Pings instead!"
        );
      }
      if (typeof body?.message !== "string" || !body.message.trim() || body.message.length > 280) {
        throw new ApiError(400, "Message required (max 280 chars)");
      }
      assertCleanText(body.message, { role: user.role, label: "That message" });
      insertMessage = body.message;
    }

    const supabase = await createSupabaseServiceClient();

    // Verify user is a current member of this team
    if (!["admin", "researcher"].includes(user.role)) {
      if (!(await isActiveMember(supabase, id, user.id))) {
        throw new ApiError(403, "Not a member of this team");
      }
    }

    const { data: msg, error } = await supabase
      .from("team_messages")
      .insert({
        team_id: id,
        user_id: user.id,
        message: insertMessage,
        message_type: requestedType,
        quick_ping_key: quickPingKey,
        clue_index: clueIndex,
      })
      .select("*, users(id, display_name, avatar_url, profile_visibility)")
      .single();

    if (error) {
      logger.error("team_chat.send_failed", { teamId: id, error: error.message });
      throw new ApiError(500, "Your message didn't send. Please try again.");
    }

    if (requestedType === "quick_ping" && quickPingKey) {
      const team = await loadTeam(supabase, id);
      const spec = QUICK_PING_MAP.get(quickPingKey);
      await recordSocialEvent(supabase, {
        userId: user.id,
        teamId: id,
        huntId: team?.hunt_id ?? null,
        eventType: spec?.isDeescalation ? "bystander_deescalate_sent" : "quick_ping_sent",
        categoryTag: quickPingKey,
        isChildAccount: childSender,
      });
    } else if (
      requestedType === "text" &&
      (body?.coach_outcome === "accepted_rewrite" ||
        body?.coach_outcome === "self_edited" ||
        body?.coach_outcome === "sent_anyway")
    ) {
      const team = await loadTeam(supabase, id);
      const eventMap = {
        accepted_rewrite: "coach_accepted_rewrite",
        self_edited: "coach_self_edited",
        sent_anyway: "coach_sent_anyway",
      } as const;
      const allowedCategories = new Set(["impatience", "blame", "bossy", "dismissive"]);
      const safeCategory =
        typeof body?.coach_category === "string" && allowedCategories.has(body.coach_category)
          ? body.coach_category
          : null;
      await recordSocialEvent(supabase, {
        userId: user.id,
        teamId: id,
        huntId: team?.hunt_id ?? null,
        eventType: eventMap[body.coach_outcome as keyof typeof eventMap],
        categoryTag: safeCategory,
        isChildAccount: false,
      });
    }

    return Response.json(
      { message: { ...msg, users: filterSender(msg.users as ChatSender | null, user.id) } },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}
