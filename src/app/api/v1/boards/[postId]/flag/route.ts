import { NextRequest } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { getAuthUser, errorResponse, ApiError } from "@/lib/utils/api-auth";
import { socialLimiter } from "@/lib/utils/rate-limit";
import { isChildAccount } from "@/lib/social/quick-pings";
import { evaluateBoardFlagWithLLM, type FlagReasonCategory } from "@/lib/social/boards";
import { logger } from "@/lib/utils/logger";
import { communityPhaseDReady, communityUnavailable } from "@/lib/social/community-release";

const VALID_REASONS = new Set<FlagReasonCategory>([
  "harassment",
  "profanity",
  "spoiler",
  "unsafe_stop",
  "other",
]);

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ postId: string }> }
) {
  if (!communityPhaseDReady()) return communityUnavailable();
  try {
    const { postId } = await params;
    const user = await getAuthUser(request);
    if (!user) throw new ApiError(401, "Not authenticated");
    await socialLimiter.check(request, user.id);

    const body = await request.json().catch(() => null);
    const reasonCategory = body?.reason_category as FlagReasonCategory;
    if (!VALID_REASONS.has(reasonCategory)) {
      throw new ApiError(400, "Choose a reason for flagging this post");
    }
    const reasonDetail =
      typeof body?.reason_detail === "string" ? body.reason_detail.trim().slice(0, 300) : null;

    const supabase = await createSupabaseServiceClient();
    const { data: post } = await supabase
      .from("community_board_posts")
      .select("id, user_id, message, message_type, moderation_status")
      .eq("id", postId)
      .maybeSingle();

    if (!post) throw new ApiError(404, "Post not found");
    if (isChildAccount(user) && post.message_type === "text") {
      throw new ApiError(403, "Cannot access restricted post");
    }

    const evaluation = await evaluateBoardFlagWithLLM({
      postText: post.message as string,
      reasonCategory,
      reasonDetail,
    });

    const { error: flagError } = await supabase.from("community_post_flags").upsert(
      {
        post_id: postId,
        reporter_id: user.id,
        reason_category: reasonCategory,
        reason_detail: reasonDetail,
        ai_decision: evaluation.decision,
        ai_rationale: evaluation.rationale,
        escalated_to_creator: evaluation.escalateToCreator,
        escalated_to_admin: evaluation.escalateToAdmin,
      },
      { onConflict: "post_id,reporter_id" }
    );

    if (flagError) {
      logger.error("community_boards.flag_failed", { postId, error: flagError.message });
      throw new ApiError(500, "Couldn't submit flag");
    }

    if (evaluation.decision === "rejected") {
      await supabase
        .from("community_board_posts")
        .update({
          moderation_status: "rejected",
          moderation_reason: evaluation.rationale,
        })
        .eq("id", postId);
    } else if (evaluation.decision === "escalated") {
      await supabase
        .from("community_board_posts")
        .update({
          moderation_status: "pending_review",
          escalated_to_creator: evaluation.escalateToCreator,
          moderation_reason: evaluation.rationale,
        })
        .eq("id", postId);
    }

    return Response.json({
      decision: evaluation.decision,
      rationale: evaluation.rationale,
      escalated_to_creator: evaluation.escalateToCreator,
      escalated_to_admin: evaluation.escalateToAdmin,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
