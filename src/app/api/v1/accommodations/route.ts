import { NextRequest } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { getAuthUser, requireRole, errorResponse, ApiError } from "@/lib/utils/api-auth";

async function teacherOverseesStudent(
  supabase: Awaited<ReturnType<typeof createSupabaseServiceClient>>,
  teacherId: string,
  studentId: string
): Promise<boolean> {
  const { data: rosters } = await supabase
    .from("rosters")
    .select("id")
    .eq("teacher_id", teacherId);
  const rosterIds = (rosters || []).map((r) => r.id as string);
  if (rosterIds.length === 0) return false;
  const { data: member } = await supabase
    .from("roster_members")
    .select("id")
    .in("roster_id", rosterIds)
    .eq("user_id", studentId)
    .maybeSingle();
  return Boolean(member);
}

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    if (!user) throw new ApiError(401, "Not authenticated");

    const { searchParams } = new URL(request.url);
    const userId = searchParams.get("user_id") || user.id;
    const supabase = await createSupabaseServiceClient();

    if (userId !== user.id && !["admin", "researcher"].includes(user.role)) {
      if (user.role === "parent") {
        const { data: child } = await supabase
          .from("users")
          .select("id")
          .eq("id", userId)
          .eq("parent_id", user.id)
          .maybeSingle();
        if (!child) {
          throw new ApiError(403, "Cannot view accommodations for a user who is not your child");
        }
      } else if (user.role === "teacher") {
        if (!(await teacherOverseesStudent(supabase, user.id, userId))) {
          throw new ApiError(403, "Cannot view accommodations for a student outside your rosters");
        }
      } else {
        throw new ApiError(403, "Cannot view other users' accommodations");
      }
    }

    const { data } = await supabase
      .from("accommodations")
      .select("*")
      .eq("user_id", userId)
      .eq("active", true);

    return Response.json({ accommodations: data || [] });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requireRole(user, "teacher", "parent", "admin");

    const body = await request.json();
    const supabase = await createSupabaseServiceClient();
    const targetUserId = typeof body?.user_id === "string" ? body.user_id : "";
    if (!targetUserId) throw new ApiError(400, "user_id required");

    if (user.role === "parent") {
      const { data: child } = await supabase
        .from("users")
        .select("id")
        .eq("id", targetUserId)
        .eq("parent_id", user.id)
        .maybeSingle();
      if (!child) throw new ApiError(403, "Cannot add accommodations for a user who is not your child");
    } else if (user.role === "teacher") {
      if (!(await teacherOverseesStudent(supabase, user.id, targetUserId))) {
        throw new ApiError(403, "Cannot add accommodations for a student outside your rosters");
      }
    }

    const { data, error } = await supabase
      .from("accommodations")
      .insert({
        user_id: body.user_id,
        accommodation_type: body.accommodation_type,
        settings: body.settings || {},
        created_by: user.id,
      })
      .select()
      .single();

    if (error) throw new ApiError(500, error.message);
    return Response.json({ accommodation: data }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    requireRole(user, "teacher", "parent", "admin");

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");
    if (!id) throw new ApiError(400, "id required");

    const supabase = await createSupabaseServiceClient();

    const { error } = await supabase
      .from("accommodations")
      .update({ active: false })
      .eq("id", id);

    if (error) throw new ApiError(500, error.message);
    return Response.json({ message: "Accommodation deactivated" });
  } catch (error) {
    return errorResponse(error);
  }
}
