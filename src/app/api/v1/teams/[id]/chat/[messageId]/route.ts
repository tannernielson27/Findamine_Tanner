import { NextRequest } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { getAuthUser, errorResponse, ApiError } from "@/lib/utils/api-auth";
import { socialLimiter } from "@/lib/utils/rate-limit";
import { assertCleanText } from "@/lib/moderation/guard";
import { isActiveMember, loadTeam } from "../../../team-rules";
import { getBlockSets, hiddenUserIds } from "@/lib/moderation/blocks";
import { isChildAccount, recordSocialEvent } from "@/lib/social/quick-pings";
import { RESET_CHIP_MAP } from "@/lib/social/teammate-coach";
import { logger } from "@/lib/utils/logger";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; messageId: string }> }
) {
  try {
    const { id, messageId } = await params;
    const user = await getAuthUser(request);
    if (!user) throw new ApiError(401, "Not authenticated");
    await socialLimiter.check(request, user.id);

    const body = await request.json().catch(() => null);
    const action = body?.action;
    if (!["edit", "retract", "reset", "check_tone"].includes(action)) {
      throw new ApiError(400, "Invalid repair action");
    }

    const supabase = await createSupabaseServiceClient();
    if (!["admin", "researcher"].includes(user.role)) {
      if (!(await isActiveMember(supabase, id, user.id))) {
        throw new ApiError(403, "Not a member of this team");
      }
    }

    const { data: msg } = await supabase
      .from("team_messages")
      .select("id, team_id, user_id, message_type, moderation_status, retracted_at")
      .eq("id", messageId)
      .eq("team_id", id)
      .maybeSingle();

    if (!msg || msg.moderation_status === "removed") {
      throw new ApiError(404, "Message not found");
    }

    const team = await loadTeam(supabase, id);
    const childViewer = isChildAccount(user);

    if (action === "check_tone") {
      if (msg.user_id === user.id) {
        throw new ApiError(400, "Use edit or retract on your own message");
      }
      const blocks = await getBlockSets(supabase, user.id);
      if (hiddenUserIds(blocks).has(msg.user_id as string)) {
        throw new ApiError(404, "Message not found");
      }
      if (childViewer && msg.message_type === "text") {
        throw new ApiError(403, "Cannot access restricted message");
      }
      await recordSocialEvent(supabase, {
        userId: user.id,
        teamId: id,
        huntId: team?.hunt_id ?? null,
        eventType: "repair_prompted",
        categoryTag: "teammate_nudge",
        isChildAccount: childViewer,
      });
      return Response.json({ ok: true, action: "check_tone" });
    }

    // Sender-only repair actions below
    if (msg.user_id !== user.id) {
      throw new ApiError(403, "You can only repair your own messages");
    }

    if (action === "edit") {
      if (childViewer) {
        throw new ApiError(403, "Free-text editing is off for explorer accounts under 13.");
      }
      if (msg.message_type !== "text") {
        throw new ApiError(400, "Only text messages can be edited");
      }
      if (msg.retracted_at) {
        throw new ApiError(400, "Taken-back messages cannot be edited");
      }
      if (typeof body?.message !== "string" || !body.message.trim() || body.message.length > 280) {
        throw new ApiError(400, "Updated message required (max 280 chars)");
      }
      assertCleanText(body.message, { role: user.role, label: "That message" });

      const { data: updated, error } = await supabase
        .from("team_messages")
        .update({ message: body.message.trim(), edited_at: new Date().toISOString() })
        .eq("id", messageId)
        .select("*, users(id, display_name, avatar_url, profile_visibility)")
        .single();

      if (error) {
        logger.error("team_chat.edit_failed", { messageId, error: error.message });
        throw new ApiError(500, "Couldn't update that message");
      }

      await recordSocialEvent(supabase, {
        userId: user.id,
        teamId: id,
        huntId: team?.hunt_id ?? null,
        eventType: "message_edited",
        isChildAccount: false,
      });

      return Response.json({ message: updated });
    }

    if (action === "retract") {
      const nowIso = new Date().toISOString();
      const { data: updated, error } = await supabase
        .from("team_messages")
        .update({
          message: "[Message taken back]",
          retracted_at: nowIso,
        })
        .eq("id", messageId)
        .select("*, users(id, display_name, avatar_url, profile_visibility)")
        .single();

      if (error) {
        logger.error("team_chat.retract_failed", { messageId, error: error.message });
        throw new ApiError(500, "Couldn't take back that message");
      }

      await recordSocialEvent(supabase, {
        userId: user.id,
        teamId: id,
        huntId: team?.hunt_id ?? null,
        eventType: "message_retracted",
        isChildAccount: childViewer,
      });

      return Response.json({ message: updated });
    }

    // action === "reset"
    const resetChip = typeof body?.reset_key === "string" ? RESET_CHIP_MAP.get(body.reset_key) : null;
    if (!resetChip) {
      throw new ApiError(400, "Invalid reset chip");
    }

    const { data: resetMsg, error } = await supabase
      .from("team_messages")
      .insert({
        team_id: id,
        user_id: user.id,
        message: resetChip.label,
        message_type: "repair_reset",
        replaces_message_id: messageId,
      })
      .select("*, users(id, display_name, avatar_url, profile_visibility)")
      .single();

    if (error) {
      logger.error("team_chat.reset_failed", { messageId, error: error.message });
      throw new ApiError(500, "Couldn't send reset message");
    }

    await recordSocialEvent(supabase, {
      userId: user.id,
      teamId: id,
      huntId: team?.hunt_id ?? null,
      eventType: "reset_chip_sent",
      categoryTag: resetChip.key,
      isChildAccount: childViewer,
    });

    return Response.json({ message: resetMsg }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
