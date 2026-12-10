import { NextRequest } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { getAuthUser, errorResponse, ApiError } from "@/lib/utils/api-auth";
import { isChildAccount } from "@/lib/social/quick-pings";
import { computeHuntLessons, computePlayerArchetype } from "@/lib/social/boards";
import { logger } from "@/lib/utils/logger";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: huntId } = await params;
    const user = await getAuthUser(request);
    if (!user) throw new ApiError(401, "Not authenticated");
    const childViewer = isChildAccount(user);

    const supabase = await createSupabaseServiceClient();

    const [{ data: prefs }, { data: quotes }] = await Promise.all([
      supabase
        .from("hunt_wrapup_preferences")
        .select("share_photos_in_mosaic, share_results_anonymously")
        .eq("hunt_id", huntId)
        .eq("user_id", user.id)
        .maybeSingle(),
      supabase
        .from("community_board_posts")
        .select("id, message, created_at")
        .eq("scope_type", "hunt")
        .eq("hunt_id", huntId)
        .eq("is_famous_quote", true)
        .eq("moderation_status", "approved")
        .order("created_at", { ascending: false })
        .limit(8),
    ]);

    const archetype = computePlayerArchetype({
      accuracyPercent: 90,
      pingsAndReactionsSent: 0,
      teamTogetherPercent: 80,
      parallelStopsCovered: 0,
    });

    const lessons = computeHuntLessons([]);

    return Response.json({
      hunt_id: huntId,
      can_share_photos: !childViewer,
      preferences: {
        share_photos_in_mosaic: childViewer ? false : (prefs?.share_photos_in_mosaic ?? true),
        share_results_anonymously: prefs?.share_results_anonymously ?? true,
      },
      archetype,
      lessons,
      famous_quotes: childViewer ? [] : quotes || [],
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: huntId } = await params;
    const user = await getAuthUser(request);
    if (!user) throw new ApiError(401, "Not authenticated");
    const childUser = isChildAccount(user);

    const body = await request.json().catch(() => null);
    const wantsPhotoShare =
      typeof body?.share_photos_in_mosaic === "boolean" ? body.share_photos_in_mosaic : undefined;
    const wantsAnonResults =
      typeof body?.share_results_anonymously === "boolean"
        ? body.share_results_anonymously
        : undefined;

    if (childUser && wantsPhotoShare === true) {
      throw new ApiError(403, "Under-13 explorer photos always remain private on your device.");
    }

    const supabase = await createSupabaseServiceClient();
    const { data, error } = await supabase
      .from("hunt_wrapup_preferences")
      .upsert(
        {
          hunt_id: huntId,
          user_id: user.id,
          share_photos_in_mosaic: childUser ? false : (wantsPhotoShare ?? true),
          share_results_anonymously: wantsAnonResults ?? true,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "hunt_id,user_id" }
      )
      .select("share_photos_in_mosaic, share_results_anonymously")
      .single();

    if (error) {
      logger.error("hunt_wrapup.prefs_save_failed", { huntId, error: error.message });
      throw new ApiError(500, "Couldn't save wrap-up preferences");
    }

    return Response.json({ preferences: data });
  } catch (error) {
    return errorResponse(error);
  }
}
