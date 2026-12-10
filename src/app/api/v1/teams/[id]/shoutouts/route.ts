import { NextRequest } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { getAuthUser, errorResponse, ApiError } from "@/lib/utils/api-auth";
import { socialLimiter } from "@/lib/utils/rate-limit";
import { isActiveMember, loadTeam } from "../../team-rules";
import { getBlockSets, hiddenUserIds } from "@/lib/moderation/blocks";
import { isAllowedShoutout } from "@/lib/social/cohesion";
import { isChildAccount, recordSocialEvent } from "@/lib/social/quick-pings";
import { logger } from "@/lib/utils/logger";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const user = await getAuthUser(request);
    if (!user) throw new ApiError(401, "Not authenticated");

    const supabase = await createSupabaseServiceClient();
    if (!["admin", "researcher"].includes(user.role)) {
      if (!(await isActiveMember(supabase, id, user.id))) {
        throw new ApiError(403, "Not a member of this team");
      }
    }

    const { data, error } = await supabase
      .from("team_shoutouts")
      .select("id, from_user_id, to_user_id, shoutout_key, created_at")
      .eq("team_id", id)
      .order("created_at", { ascending: false });

    if (error) {
      logger.error("team_shoutouts.load_failed", { teamId: id, error: error.message });
      throw new ApiError(500, "Couldn't load shout-outs");
    }

    const blocks = await getBlockSets(supabase, user.id);
    const hidden = hiddenUserIds(blocks);
    const visible = (data || []).filter(
      (s) => !hidden.has(s.from_user_id as string) && !hidden.has(s.to_user_id as string)
    );

    return Response.json({ shoutouts: visible });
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
    const toUserId = typeof body?.to_user_id === "string" ? body.to_user_id : "";
    if (!toUserId || toUserId === user.id) {
      throw new ApiError(400, "Choose a teammate to thank");
    }
    if (!isAllowedShoutout(body?.shoutout_key)) {
      throw new ApiError(400, "Invalid shout-out option");
    }

    const supabase = await createSupabaseServiceClient();
    if (!["admin", "researcher"].includes(user.role)) {
      if (!(await isActiveMember(supabase, id, user.id))) {
        throw new ApiError(403, "Not a member of this team");
      }
    }

    if (!(await isActiveMember(supabase, id, toUserId))) {
      throw new ApiError(400, "That player is not an active member of this team");
    }
    const blocks = await getBlockSets(supabase, user.id);
    if (hiddenUserIds(blocks).has(toUserId)) {
      throw new ApiError(403, "Cannot send a shout-out to this player");
    }

    const { data, error } = await supabase
      .from("team_shoutouts")
      .upsert(
        {
          team_id: id,
          from_user_id: user.id,
          to_user_id: toUserId,
          shoutout_key: body.shoutout_key,
        },
        { onConflict: "team_id,from_user_id,to_user_id,shoutout_key" }
      )
      .select("id, from_user_id, to_user_id, shoutout_key, created_at")
      .single();

    if (error) {
      logger.error("team_shoutouts.save_failed", { teamId: id, error: error.message });
      throw new ApiError(500, "Couldn't send shout-out");
    }

    const team = await loadTeam(supabase, id);
    await recordSocialEvent(supabase, {
      userId: user.id,
      teamId: id,
      huntId: team?.hunt_id ?? null,
      eventType: "shoutout_sent",
      categoryTag: body.shoutout_key,
      isChildAccount: isChildAccount(user),
    });

    return Response.json({ shoutout: data }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
