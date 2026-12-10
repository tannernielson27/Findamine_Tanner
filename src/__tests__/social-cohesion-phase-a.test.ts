import { describe, it, expect } from "vitest";
import {
  QUICK_PINGS,
  TEAM_PLAY_PACT_ITEMS,
  formatQuickPingMessage,
  isAllowedQuickPing,
  isAllowedReaction,
  isChildAccount,
  summarizeReactions,
} from "@/lib/social/quick-pings";

describe("Phase A social cohesion & COPPA-safe quick-pings", () => {
  it("identifies under-13 child accounts by role or effective_band", () => {
    expect(isChildAccount({ role: "child", effective_band: "adult" })).toBe(true);
    expect(isChildAccount({ role: "player", effective_band: "child" })).toBe(true);
    expect(isChildAccount({ role: "player", effective_band: "teen" })).toBe(false);
    expect(isChildAccount({ role: "adult", effective_band: null })).toBe(false);
    expect(isChildAccount(null)).toBe(false);
  });

  it("validates quick-ping keys against the server whitelist", () => {
    for (const ping of QUICK_PINGS) {
      expect(isAllowedQuickPing(ping.key)).toBe(true);
    }
    expect(isAllowedQuickPing("custom_free_text")).toBe(false);
    expect(isAllowedQuickPing("")).toBe(false);
    expect(isAllowedQuickPing(null)).toBe(false);
  });

  it("formats quick-ping messages server-side with optional clue numbers", () => {
    expect(formatQuickPingMessage("heading_to_clue")).toBe("🧭 Heading to next clue");
    expect(formatQuickPingMessage("heading_to_clue", 3)).toBe("🧭 Heading to Clue #3");
    expect(formatQuickPingMessage("wait_up", 4)).toBe("🏃 Wait up—almost there! (Clue #4)");
    expect(formatQuickPingMessage("wait_up", -5)).toBe("🏃 Wait up—almost there!");
    expect(formatQuickPingMessage("unknown_key", 2)).toBeNull();
  });

  it("validates preset reactions and aggregates per-viewer counts", () => {
    expect(isAllowedReaction("thumbs_up")).toBe(true);
    expect(isAllowedReaction("celebrate")).toBe(true);
    expect(isAllowedReaction("angry_face")).toBe(false);

    const summary = summarizeReactions(
      [
        { message_id: "m1", user_id: "u1", reaction_key: "thumbs_up" },
        { message_id: "m1", user_id: "u2", reaction_key: "thumbs_up" },
        { message_id: "m1", user_id: "u2", reaction_key: "celebrate" },
        { message_id: "m1", user_id: "u3", reaction_key: "not_allowed" },
      ],
      "u1"
    );

    expect(summary.m1?.thumbs_up).toEqual({ count: 2, reacted_by_me: true });
    expect(summary.m1?.celebrate).toEqual({ count: 1, reacted_by_me: false });
    expect((summary.m1 as Record<string, unknown>)?.not_allowed).toBeUndefined();
  });

  it("includes co-created Team Play Pact items", () => {
    expect(TEAM_PLAY_PACT_ITEMS.length).toBe(3);
  });
});
