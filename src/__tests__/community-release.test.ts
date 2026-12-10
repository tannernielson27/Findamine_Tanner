import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const auth = vi.hoisted(() => vi.fn());
const database = vi.hoisted(() => vi.fn());
vi.mock("@/lib/utils/api-auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/utils/api-auth")>()),
  getAuthUser: auth,
}));
vi.mock("@/lib/supabase/server", () => ({ createSupabaseServiceClient: database }));

import { GET as listPosts, POST as createPost } from "@/app/api/v1/boards/route";
import { POST as flagPost } from "@/app/api/v1/boards/[postId]/flag/route";
import { GET as getWrapup, PATCH as updateWrapup } from "@/app/api/v1/hunts/[id]/wrapup/route";

describe("unfinished community features are unavailable", () => {
  it("refuses all Phase D API entry points before authentication or data access", async () => {
    const request = new NextRequest("https://findamine.example/api");
    const postContext = { params: Promise.resolve({ postId: "post" }) };
    const huntContext = { params: Promise.resolve({ id: "hunt" }) };
    const responses = await Promise.all([
      listPosts(request), createPost(request), flagPost(request, postContext),
      getWrapup(request, huntContext), updateWrapup(request, huntContext),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(404);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
    expect(auth).not.toHaveBeenCalled();
    expect(database).not.toHaveBeenCalled();
  });
});
