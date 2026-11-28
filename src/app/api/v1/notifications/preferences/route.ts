import { NextRequest } from "next/server";
import { createSupabaseServiceClient } from "@/lib/supabase/server";
import { getAuthUser, errorResponse, ApiError } from "@/lib/utils/api-auth";
import { generalLimiter } from "@/lib/utils/rate-limit";
import { assertTrustedOrigin } from "@/lib/utils/origin";
import { normalizePreferences, parsePreferencesUpdate } from "@/lib/notifications/preferences";

/**
 * The signed-in player's notification settings (Settings > Notifications).
 *
 * PUT changes only the fields it is sent (validated by
 * parsePreferencesUpdate), so flipping one toggle never resets the others.
 * Child accounts can't turn email on: their sign-in address may not be a
 * mailbox they read, and notice emails aren't meant for children.
 */

export async function GET(request: NextRequest) {
  try {
    const user = await getAuthUser(request);
    if (!user) throw new ApiError(401, "Not authenticated");

    const supabase = await createSupabaseServiceClient();

    const { data, error } = await supabase
      .from("notification_preferences")
      .select("push_enabled, email_enabled, disabled_types")
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) throw new ApiError(500, "We couldn't load your notification settings.");

    return Response.json({ preferences: normalizePreferences(data) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(request: NextRequest) {
  try {
    assertTrustedOrigin(request);
    const user = await getAuthUser(request);
    if (!user) throw new ApiError(401, "Not authenticated");
    await generalLimiter.check(request, user.id);

    const parsed = parsePreferencesUpdate(await request.json().catch(() => null));
    if (!parsed.ok) throw new ApiError(400, parsed.error);
    if (user.role === "child" && parsed.value.email_enabled === true) {
      throw new ApiError(403, "Email notifications aren't available for child accounts.");
    }

    const supabase = await createSupabaseServiceClient();
    const { data, error } = await supabase
      .from("notification_preferences")
      .upsert({ user_id: user.id, ...parsed.value }, { onConflict: "user_id" })
      .select("push_enabled, email_enabled, disabled_types")
      .single();

    if (error) throw new ApiError(500, "We couldn't save your notification settings.");
    return Response.json({ preferences: normalizePreferences(data) });
  } catch (error) {
    return errorResponse(error);
  }
}
