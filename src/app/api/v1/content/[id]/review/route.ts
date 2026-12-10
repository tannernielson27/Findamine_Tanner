import { NextRequest } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { getAuthUser, requireRole, errorResponse, ApiError } from "@/lib/utils/api-auth";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const user = await getAuthUser(request);
    requireRole(user, "teacher", "admin");

    const body = await request.json();
    if (!["approved", "rejected", "revision_requested"].includes(body.status)) {
      throw new ApiError(400, "Invalid review status");
    }

    const supabase = await createSupabaseServiceClient();

    if (user.role === "teacher") {
      const { data: sub } = await supabase
        .from("content_submissions")
        .select("id, hunt_id")
        .eq("id", id)
        .maybeSingle();
      if (!sub) throw new ApiError(404, "Submission not found");
      if (!sub.hunt_id) {
        throw new ApiError(403, "Only admins can review submissions not tied to your hunt");
      }
      const { data: hunt } = await supabase
        .from("hunts")
        .select("created_by")
        .eq("id", sub.hunt_id)
        .maybeSingle();
      if (!hunt || hunt.created_by !== user.id) {
        throw new ApiError(403, "You can only review submissions for hunts you created");
      }
    }

    const { data, error } = await supabase
      .from("content_submissions")
      .update({
        review_status: body.status,
        reviewed_by: user.id,
        review_notes: body.notes || null,
      })
      .eq("id", id)
      .select()
      .single();

    if (error) throw new ApiError(500, error.message);
    return Response.json({ submission: data });
  } catch (error) {
    return errorResponse(error);
  }
}
