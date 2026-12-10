import { NextRequest } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { getAuthUser, errorResponse, ApiError } from "@/lib/utils/api-auth";
import { socialLimiter } from "@/lib/utils/rate-limit";
import { isActiveMember, loadTeam } from "../../../../team-rules";
import { getBlockSets, hiddenUserIds } from "@/lib/moderation/blocks";
import {
  isAllowedReaction,
  isChildAccount,
  recordSocialEvent,
  summarizeReactions,
} from "@/lib/social/quick-pings";
import { logger } from "@/lib/utils/logger";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; messageId: string }> }
) {
  try {
    const { id, messageId } = await params;
    const user = await getAuthUser(request);
    if (!user) throw new ApiError(401, "Not authenticated");
    await socialLimiter.check(request, user.id);

    const body = await request.json().catch(() => null);
    if (!isAllowedReaction(body?.reaction_key)) {
      throw new ApiError(400, "Invalid reaction");
    }
    const reactionKey = body.reaction_key;

    const supabase = await createSupabaseServiceClient();

    if (!["admin", "researcher"].includes(user.role)) {
      if (!(await isActiveMember(supabase, id, user.id))) {
        throw new ApiError(403, "Not a member of this team");
      }
    }

    const { data: msg } = await supabase
      .from("team_messages")
      .select("id, team_id, user_id, message_type, moderation_status")
      .eq("id", messageId)
      .eq("team_id", id)
      .maybeSingle();

    if (!msg || msg.moderation_status === "removed") {
      throw new ApiError(404, "Message not found");
    }
    const blocks = await getBlockSets(supabase, user.id);
    if (hiddenUserIds(blocks).has(msg.user_id as string)) {
      throw new ApiError(404, "Message not found");
    }
    if (isChildAccount(user) && msg.message_type === "text") {
      throw new ApiError(403, "Cannot react to restricted message");
    }

    const { data: existing } = await supabase
      .from("team_message_reactions")
      .select("id")
      .eq("message_id", messageId)
      .eq("user_id", user.id)
      .eq("reaction_key", reactionKey)
      .maybeSingle();

    let active: boolean;
    if (existing) {
      const { error } = await supabase
        .from("team_message_reactions")
        .delete()
        .eq("id", existing.id);
      if (error) {
        logger.error("team_chat.react_delete_failed", { messageId, error: error.message });
        throw new ApiError(500, "Couldn't update reaction");
      }
      active = false;
    } else {
      const { error } = await supabase
        .from("team_message_reactions")
        .insert({ message_id: messageId, user_id: user.id, reaction_key: reactionKey });
      if (error) {
        logger.error("team_chat.react_insert_failed", { messageId, error: error.message });
        throw new ApiError(500, "Couldn't save reaction");
      }
      active = true;
    }

    const { data: allRows } = await supabase
      .from("team_message_reactions")
      .select("message_id, user_id, reaction_key")
      .eq("message_id", messageId);

    const summary = summarizeReactions(allRows || [], user.id)[messageId] ?? {};

    if (active) {
      const team = await loadTeam(supabase, id);
      await recordSocialEvent(supabase, {
        userId: user.id,
        teamId: id,
        huntId: team?.hunt_id ?? null,
        eventType: "reaction_toggled",
        categoryTag: reactionKey,
        isChildAccount: isChildAccount(user),
      });
    }

    return Response.json({ active, reactions: summary });
  } catch (error) {
    return errorResponse(error);
  }
}
