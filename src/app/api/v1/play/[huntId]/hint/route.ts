import { NextRequest } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { getAuthUser, errorResponse, ApiError } from "@/lib/utils/api-auth";
import { playLimiter } from "@/lib/utils/rate-limit";
import { assertStopOpen } from "../../_lib/stop-access";
import { assertStopStarted } from "../../_lib/stop-start";
import { assertChallengeReleased, clampHintLevel } from "../../_lib/challenge-access";
import { internalError } from "@/lib/utils/internal-error";

const ROUTE = "/api/v1/play/[huntId]/hint";

/**
 * 4-level hint system:
 * Level 1: General encouragement + restate question
 * Level 2: Point toward relevant information
 * Level 3: Narrow down answer space
 * Level 4: Give answer structure with one piece missing
 *
 * find_completions.hints_used is the highest level revealed and is never
 * lowered (as clue_hints_used in ../clue-hint). Asking for a level at or below
 * it returns that hint again at no cost, which is how the play screen shows a
 * paid hint again after a reload.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ huntId: string }> }
) {
  try {
    const { huntId } = await params;
    const user = await getAuthUser(request);
    if (!user) throw new ApiError(401, "Not authenticated");
    await playLimiter.check(request, user.id);

    const body = await request.json();
    const { find_id, level } = body;

    if (!find_id) throw new ApiError(400, "find_id required");
    const hintLevel = clampHintLevel(level);

    const supabase = await createSupabaseServiceClient();

    // Get active session
    const { data: session } = await supabase
      .from("play_sessions")
      .select("id, metadata")
      .eq("hunt_id", huntId)
      .eq("user_id", user.id)
      .eq("status", "active")
      .single();

    if (!session) throw new ApiError(404, "No active play session");

    // Clue delivery: only the player's current stop (any stop in all-at-once mode).
    const { navigationHelp } = await assertStopOpen(supabase, { huntId, userId: user.id, session, findId: find_id, route: ROUTE });
    // Challenge hints describe the stop: none before the stop is started, and
    // on Medium and Hard hunts none before the player has arrived.
    const completion = await assertStopStarted(supabase, session.id, find_id);
    assertChallengeReleased(navigationHelp, completion);

    // hints_used only goes up. A level at or below it is a re-read of a hint
    // the player already has (after a reload, say): free, nothing recorded.
    const usedBefore = completion.hints_used ?? 0;
    const isNewLevel = hintLevel > usedBefore;
    const hintsUsedNow = Math.max(usedBefore, hintLevel);
    const recordLevel = async () => {
      if (!isNewLevel) return;
      // Conditional on the value read above, so a concurrent request for a
      // lower level can't overwrite a higher one.
      const update = supabase.from("find_completions").update({ hints_used: hintLevel }).eq("id", completion.id);
      const { error: updateError } = await (completion.hints_used == null
        ? update.is("hints_used", null)
        : update.lt("hints_used", hintLevel));
      if (updateError) throw internalError(ROUTE, updateError);
    };

    // Get task content for this find
    const { data: find } = await supabase
      .from("finds")
      .select("tasks(id, content, challenge_type)")
      .eq("id", find_id)
      .single();

    const task = find?.tasks as unknown as { id: string; content: Record<string, unknown>; challenge_type: string } | null;

    // Check cached hint first
    if (task) {
      const { data: cached } = await supabase
        .from("ai_hint_cache")
        .select("id, hint_text")
        .eq("task_id", task.id)
        .eq("hint_level", hintLevel)
        .eq("status", "active")
        .maybeSingle();

      if (cached) {
        if (isNewLevel) {
          // Atomically increment usage count
          await supabase.rpc("increment_hint_usage", {
            p_cache_id: cached.id,
          });
        }
        await recordLevel();

        return Response.json({ hint: cached.hint_text, level: hintLevel, hints_used: hintsUsedNow, source: "cache" });
      }
    }

    // Generate hint based on level (fallback templates)
    const hints = task?.content?.hints as string[] | undefined;
    let hintText: string;

    if (hints && hints[hintLevel - 1]) {
      hintText = hints[hintLevel - 1];
    } else {
      // Fallback generic hints
      const genericHints = [
        "Take a moment to look around. What do you notice about this location? Re-read the clue carefully.",
        "Think about what the clue is really asking. The answer is connected to something you can observe here.",
        "You're getting closer! Focus on the most specific detail in the clue. The answer is right in front of you.",
        "Almost there! Go back to the main thing the clue points to. Look at it one more time and count or describe exactly what you see.",
      ];
      hintText = genericHints[hintLevel - 1];
    }

    await recordLevel();

    // Log in feedback_log (new hints only, not re-reads)
    if (isNewLevel) {
      await supabase.from("feedback_log").insert({
        user_id: user.id,
        feedback_text: hintText,
        trigger_type: "hint_requested",
        context_type: "find",
        context_id: find_id,
        generated_by: "template",
      });
    }

    return Response.json({ hint: hintText, level: hintLevel, hints_used: hintsUsedNow, source: "template" });
  } catch (error) {
    return errorResponse(error);
  }
}
