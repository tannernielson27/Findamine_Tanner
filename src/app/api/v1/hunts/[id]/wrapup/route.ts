import { NextRequest } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { getAuthUser, errorResponse, ApiError } from "@/lib/utils/api-auth";
import { isChildAccount } from "@/lib/social/quick-pings";
import {
  computeHuntLessons,
  computePlayerArchetype,
  type HuntTeamAggregate,
} from "@/lib/social/boards";
import { communityPhaseDReady, communityUnavailable } from "@/lib/social/community-release";
import { logger } from "@/lib/utils/logger";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    if (!communityPhaseDReady()) return communityUnavailable();

    const { id: huntId } = await params;
    const user = await getAuthUser(request);
    if (!user) throw new ApiError(401, "Not authenticated");
    const childViewer = isChildAccount(user);

    const supabase = await createSupabaseServiceClient();

    const [
      { data: prefs },
      { data: quotes },
      { data: userSession },
      { data: huntFinds },
      { data: teamMemberRow },
      { data: huntTeams },
      { data: allWrapupPrefs },
    ] = await Promise.all([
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
      supabase
        .from("play_sessions")
        .select("id, finds_completed, total_score, started_at, completed_at")
        .eq("hunt_id", huntId)
        .eq("user_id", user.id)
        .order("started_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
      supabase
        .from("finds")
        .select("id")
        .eq("hunt_id", huntId),
      supabase
        .from("team_members")
        .select("team_id, teams!inner(hunt_id)")
        .eq("user_id", user.id)
        .eq("status", "active")
        .eq("teams.hunt_id", huntId)
        .limit(1)
        .maybeSingle(),
      supabase
        .from("teams")
        .select("id")
        .eq("hunt_id", huntId),
      supabase
        .from("hunt_wrapup_preferences")
        .select("user_id, share_photos_in_mosaic")
        .eq("hunt_id", huntId),
    ]);

    const totalFinds = (huntFinds || []).length;
    const completedFinds = Number(userSession?.finds_completed ?? 0);
    const accuracyPercent =
      totalFinds > 0 ? Math.min(100, Math.round((completedFinds / totalFinds) * 100)) : 0;

    let pingsAndReactionsSent = 0;
    const userTeamId = (teamMemberRow?.team_id as string | undefined) ?? null;
    if (userTeamId) {
      const [{ count: msgCount }, { count: reactCount }] = await Promise.all([
        supabase
          .from("team_messages")
          .select("id", { count: "exact", head: true })
          .eq("team_id", userTeamId)
          .eq("user_id", user.id),
        supabase
          .from("team_message_reactions")
          .select("id", { count: "exact", head: true })
          .eq("user_id", user.id),
      ]);
      pingsAndReactionsSent = (msgCount ?? 0) + (reactCount ?? 0);
    }

    const archetype = computePlayerArchetype({
      accuracyPercent,
      pingsAndReactionsSent,
      teamTogetherPercent: userTeamId ? 80 : 0,
      parallelStopsCovered: 0,
    });

    // Aggregate team lessons only from real completed sessions on this hunt
    const teamAggregates: HuntTeamAggregate[] = [];
    const teamIds = (huntTeams || []).map((t) => t.id as string);
    if (teamIds.length >= 4) {
      const { data: allSessions } = await supabase
        .from("play_sessions")
        .select("user_id, finds_completed, started_at, completed_at")
        .eq("hunt_id", huntId)
        .eq("status", "completed");

      const sessionByUser = new Map(
        (allSessions || []).map((s) => [s.user_id as string, s])
      );

      for (const tid of teamIds) {
        const [{ data: members }, { count: teamMsgs }] = await Promise.all([
          supabase
            .from("team_members")
            .select("user_id")
            .eq("team_id", tid)
            .eq("status", "active"),
          supabase
            .from("team_messages")
            .select("id", { count: "exact", head: true })
            .eq("team_id", tid),
        ]);
        const memberSessions = (members || [])
          .map((m) => sessionByUser.get(m.user_id as string))
          .filter((s): s is NonNullable<typeof s> => Boolean(s));
        if (memberSessions.length === 0) continue;

        const avgDuration =
          memberSessions.reduce((sum, s) => {
            if (!s.started_at || !s.completed_at) return sum;
            return (
              sum +
              Math.max(
                1,
                (new Date(s.completed_at as string).getTime() -
                  new Date(s.started_at as string).getTime()) /
                  60000
              )
            );
          }, 0) / memberSessions.length;

        const avgAcc =
          totalFinds > 0
            ? memberSessions.reduce(
                (sum, s) =>
                  sum + Math.min(100, (Number(s.finds_completed ?? 0) / totalFinds) * 100),
                0
              ) / memberSessions.length
            : 0;

        teamAggregates.push({
          strategy: memberSessions.length >= 2 ? "together" : "split_up",
          usedMessaging: (teamMsgs ?? 0) > 0,
          durationMinutes: avgDuration,
          accuracyPercent: avgAcc,
        });
      }
    }

    const lessons = computeHuntLessons(teamAggregates);

    // Build 13+ opted-in photo mosaic entries (excluding child accounts and opt-outs)
    const optedOutUsers = new Set(
      (allWrapupPrefs || [])
        .filter((p) => p.share_photos_in_mosaic === false)
        .map((p) => p.user_id as string)
    );
    const findIds = (huntFinds || []).map((f) => f.id as string);
    let mosaicPhotos: Array<{ id: string; find_id: string; storage_ref: string }> = [];
    if (findIds.length > 0) {
      const { data: photoRows } = await supabase
        .from("find_photos")
        .select("id, find_id, uploaded_by, storage_ref, local_only, users(role)")
        .in("find_id", findIds)
        .eq("local_only", false)
        .not("storage_ref", "is", null)
        .order("created_at", { ascending: false })
        .limit(24);
      mosaicPhotos = (photoRows || [])
        .filter((row) => {
          const uid = row.uploaded_by as string;
          const u = row.users as { role?: string } | null;
          return uid && u?.role !== "child" && !optedOutUsers.has(uid);
        })
        .slice(0, 12)
        .map((row) => ({
          id: row.id as string,
          find_id: row.find_id as string,
          storage_ref: row.storage_ref as string,
        }));
    }

    return Response.json({
      hunt_id: huntId,
      can_share_photos: !childViewer,
      preferences: {
        share_photos_in_mosaic: childViewer ? false : (prefs?.share_photos_in_mosaic ?? true),
        share_results_anonymously: prefs?.share_results_anonymously ?? true,
      },
      archetype,
      lessons,
      mosaic_photos: mosaicPhotos,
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
    if (!communityPhaseDReady()) return communityUnavailable();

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
