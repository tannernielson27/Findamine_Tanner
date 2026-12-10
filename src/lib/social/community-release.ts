/**
 * Phase D is unfinished: authorization, moderation, privacy and real-data
 * integration need review and end-to-end tests before these routes open.
 * This is deliberately not an environment switch; enabling it requires a
 * reviewed code change after the release requirements are met.
 */
export function communityPhaseDReady(): boolean {
  return false;
}

export function communityUnavailable(): Response {
  return Response.json({ error: "Not found" }, { status: 404, headers: { "Cache-Control": "no-store" } });
}
