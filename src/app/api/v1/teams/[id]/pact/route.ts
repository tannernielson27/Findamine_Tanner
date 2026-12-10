import { NextRequest } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { getAuthUser, errorResponse, ApiError } from "@/lib/utils/api-auth";
import { socialLimiter } from "@/lib/utils/rate-limit";
import { isActiveMember, loadTeam } from "../../team-rules";
import {
  TEAM_PLAY_PACT_VERSION,
  isChildAccount,
  recordSocialEvent,
} from "@/lib/social/quick-pings";
import { logger } from "@/lib/utils/logger";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const user = await getAuthUser(request);
    if (!user) throw new ApiError(401, "Not authenticated");
    await socialLimiter.check(request, user.id);

    const supabase = await createSupabaseServiceClient();

    if (!["admin", "researcher"].includes(user.role)) {
      if (!(await isActiveMember(supabase, id, user.id))) {
        throw new ApiError(403, "Not a member of this team");
      }
    }

    const { data: existing } = await supabase
      .from("team_play_pacts")
      .select("id")
      .eq("team_id", id)
      .eq("user_id", user.id)
      .eq("pact_version", TEAM_PLAY_PACT_VERSION)
      .maybeSingle();

    if (!existing) {
      const { error } = await supabase
        .from("team_play_pacts")
        .upsert(
          {
            team_id: id,
            user_id: user.id,
            pact_version: TEAM_PLAY_PACT_VERSION,
          },
          { onConflict: "team_id,user_id,pact_version" }
        );

      if (error) {
        logger.error("team_pact.accept_failed", { teamId: id, error: error.message });
        throw new ApiError(500, "Couldn't save your Team Play Pact");
      }

      const team = await loadTeam(supabase, id);
      await recordSocialEvent(supabase, {
        userId: user.id,
        teamId: id,
        huntId: team?.hunt_id ?? null,
        eventType: "pact_accepted",
        categoryTag: TEAM_PLAY_PACT_VERSION,
        isChildAccount: isChildAccount(user),
      });
    }

    return Response.json({ accepted: true, pact_version: TEAM_PLAY_PACT_VERSION });
  } catch (error) {
    return errorResponse(error);
  }
}
