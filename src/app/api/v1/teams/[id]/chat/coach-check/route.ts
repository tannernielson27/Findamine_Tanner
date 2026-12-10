import { NextRequest } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { getAuthUser, errorResponse, ApiError } from "@/lib/utils/api-auth";
import { socialLimiter } from "@/lib/utils/rate-limit";
import { assertCleanText } from "@/lib/moderation/guard";
import { isActiveMember, loadTeam } from "../../../team-rules";
import { isChildAccount, recordSocialEvent } from "@/lib/social/quick-pings";
import { evaluateMessageTone } from "@/lib/social/teammate-coach";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const user = await getAuthUser(request);
    if (!user) throw new ApiError(401, "Not authenticated");
    if (isChildAccount(user)) {
      throw new ApiError(403, "Free-text chat is off for explorer accounts under 13.");
    }
    await socialLimiter.check(request, user.id);

    const body = await request.json().catch(() => null);
    if (typeof body?.message !== "string" || !body.message.trim() || body.message.length > 280) {
      throw new ApiError(400, "Message required (max 280 chars)");
    }

    // Hard-block severe slurs/threats first
    assertCleanText(body.message, { role: user.role, label: "That message" });

    const supabase = await createSupabaseServiceClient();
    if (!["admin", "researcher"].includes(user.role)) {
      if (!(await isActiveMember(supabase, id, user.id))) {
        throw new ApiError(403, "Not a member of this team");
      }
    }

    const evaluation = evaluateMessageTone(body.message);
    if (evaluation.status === "coach") {
      const team = await loadTeam(supabase, id);
      await recordSocialEvent(supabase, {
        userId: user.id,
        teamId: id,
        huntId: team?.hunt_id ?? null,
        eventType: "coach_shown",
        categoryTag: evaluation.category ?? null,
        isChildAccount: false,
      });
    }

    return Response.json(evaluation);
  } catch (error) {
    return errorResponse(error);
  }
}
