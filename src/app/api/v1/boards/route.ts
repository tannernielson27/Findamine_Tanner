import { NextRequest } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { getAuthUser, errorResponse, ApiError } from "@/lib/utils/api-auth";
import { socialLimiter } from "@/lib/utils/rate-limit";
import { assertCleanText } from "@/lib/moderation/guard";
import { filterProfileForViewer } from "@/lib/utils/privacy";
import { getBlockSets, hiddenUserIds, withoutAuthors } from "@/lib/moderation/blocks";
import {
  formatQuickPingMessage,
  isAllowedQuickPing,
  isChildAccount,
} from "@/lib/social/quick-pings";
import { evaluateMessageTone } from "@/lib/social/teammate-coach";
import type { BoardScopeType } from "@/lib/social/boards";
import { logger } from "@/lib/utils/logger";
import { communityPhaseDReady, communityUnavailable } from "@/lib/social/community-release";

const VALID_SCOPES = new Set<BoardScopeType>(["global", "hunt", "find"]);

function parseScope(params: URLSearchParams): {
  scopeType: BoardScopeType;
  huntId: string | null;
  findId: string | null;
} {
  const scopeRaw = params.get("scope") || "global";
  if (!VALID_SCOPES.has(scopeRaw as BoardScopeType)) {
    throw new ApiError(400, "Invalid board scope");
  }
  const scopeType = scopeRaw as BoardScopeType;
  const huntId = params.get("hunt_id") || null;
  const findId = params.get("find_id") || null;

  if (scopeType === "hunt" && !huntId) throw new ApiError(400, "hunt_id required for hunt board");
  if (scopeType === "find" && !findId) throw new ApiError(400, "find_id required for clue board");
  return { scopeType, huntId, findId };
}

export async function GET(request: NextRequest) {
  if (!communityPhaseDReady()) return communityUnavailable();
  try {
    const user = await getAuthUser(request);
    if (!user) throw new ApiError(401, "Not authenticated");

    const { searchParams } = new URL(request.url);
    const { scopeType, huntId, findId } = parseScope(searchParams);
    const limit = Math.min(parseInt(searchParams.get("limit") || "50") || 50, 100);
    const childViewer = isChildAccount(user);

    const supabase = await createSupabaseServiceClient();
    let query = supabase
      .from("community_board_posts")
      .select("*, users(id, display_name, avatar_url, profile_visibility)")
      .eq("scope_type", scopeType)
      .eq("moderation_status", "approved")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (huntId) query = query.eq("hunt_id", huntId);
    if (findId) query = query.eq("find_id", findId);
    if (childViewer) query = query.neq("message_type", "text");

    const { data, error } = await query;
    if (error) {
      logger.error("community_boards.load_failed", { scopeType, error: error.message });
      throw new ApiError(500, "Couldn't load the message board.");
    }

    const blocks = await getBlockSets(supabase, user.id);
    const hidden = hiddenUserIds(blocks);
    const visible = withoutAuthors(data || [], (p) => p.user_id as string, hidden)
      .reverse()
      .map((p) => {
        const author = p.users as {
          id: string;
          display_name: string | null;
          avatar_url: string | null;
          profile_visibility?: Record<string, string>;
        } | null;
        const rel = author?.id === user.id ? ("self" as const) : ("public" as const);
        return {
          ...p,
          users: author?.id ? { id: author.id, ...filterProfileForViewer(author, rel) } : null,
        };
      });

    return Response.json({
      posts: visible,
      can_send_text: !childViewer,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  if (!communityPhaseDReady()) return communityUnavailable();
  try {
    const user = await getAuthUser(request);
    if (!user) throw new ApiError(401, "Not authenticated");
    await socialLimiter.check(request, user.id);

    const body = await request.json().catch(() => null);
    const scopeType: BoardScopeType = VALID_SCOPES.has(body?.scope_type)
      ? body.scope_type
      : "global";
    const huntId = typeof body?.hunt_id === "string" ? body.hunt_id : null;
    const findId = typeof body?.find_id === "string" ? body.find_id : null;

    if (scopeType === "hunt" && !huntId) throw new ApiError(400, "hunt_id required");
    if (scopeType === "find" && !findId) throw new ApiError(400, "find_id required");

    const childSender = isChildAccount(user);
    const requestedType =
      body?.message_type === "quick_ping" || (body?.quick_ping_key && !body?.message)
        ? "quick_ping"
        : body?.is_famous_quote
          ? "quote"
          : "text";

    let messageText: string;
    let quickPingKey: string | null = null;

    if (requestedType === "quick_ping") {
      if (!isAllowedQuickPing(body?.quick_ping_key)) {
        throw new ApiError(400, "Unknown quick-ping option");
      }
      const formatted = formatQuickPingMessage(body.quick_ping_key);
      if (!formatted) throw new ApiError(400, "Unknown quick-ping option");
      messageText = formatted;
      quickPingKey = body.quick_ping_key;
    } else {
      if (childSender) {
        throw new ApiError(
          403,
          "Free-text posts are off for explorer accounts under 13. Use Quick-Pings instead!"
        );
      }
      if (typeof body?.message !== "string" || !body.message.trim() || body.message.length > 400) {
        throw new ApiError(400, "Message required (max 400 chars)");
      }
      assertCleanText(body.message, { role: user.role, label: "That post" });

      if (!body?.confirm_coach) {
        const coach = evaluateMessageTone(body.message);
        if (coach.status === "coach") {
          return Response.json(coach, { status: 200 });
        }
      }
      messageText = body.message.trim();
    }

    const supabase = await createSupabaseServiceClient();
    const { data: post, error } = await supabase
      .from("community_board_posts")
      .insert({
        scope_type: scopeType,
        hunt_id: huntId,
        find_id: findId,
        user_id: user.id,
        message_type: requestedType === "quote" ? "quote" : requestedType,
        quick_ping_key: quickPingKey,
        message: messageText,
        is_famous_quote: Boolean(body?.is_famous_quote && !childSender),
      })
      .select("*, users(id, display_name, avatar_url, profile_visibility)")
      .single();

    if (error) {
      logger.error("community_boards.post_failed", { scopeType, error: error.message });
      throw new ApiError(500, "Your post didn't send. Please try again.");
    }

    return Response.json({ status: "posted", post }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
