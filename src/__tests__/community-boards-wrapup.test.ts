import { describe, it, expect } from "vitest";
import {
  computeHuntLessons,
  computePlayerArchetype,
  evaluateBoardFlag,
} from "@/lib/social/boards";

describe("Phase D Community Boards & AI/Rule Moderation", () => {
  it("escalates unsafe_stop notices to both Hunt Creator and Site Admins", () => {
    const result = evaluateBoardFlag({
      postText: "The gate at stop 3 is locked",
      reasonCategory: "unsafe_stop",
    });
    expect(result.decision).toBe("escalated");
    expect(result.escalateToCreator).toBe(true);
    expect(result.escalateToAdmin).toBe(true);
  });

  it("auto-rejects clear profanity or derogatory language", () => {
    const result = evaluateBoardFlag({
      postText: "You are an idiot and a loser",
      reasonCategory: "harassment",
    });
    expect(result.decision).toBe("rejected");
    expect(result.escalateToAdmin).toBe(true);
  });

  it("escalates spoilers and detailed borderline flags for creator/admin review", () => {
    const spoiler = evaluateBoardFlag({
      postText: "The answer is behind the red bench",
      reasonCategory: "spoiler",
    });
    expect(spoiler.decision).toBe("escalated");
    expect(spoiler.escalateToCreator).toBe(true);
    expect(spoiler.escalateToAdmin).toBe(true);
  });

  it("approves harmless posts with no policy violation", () => {
    const ok = evaluateBoardFlag({
      postText: "Loved the park trail today!",
      reasonCategory: "other",
      reasonDetail: "",
    });
    expect(ok.decision).toBe("approved");
  });
});

describe("Phase D Positive-Only Archetypes & Hunt Lessons", () => {
  it("assigns positive-only archetypes celebrating player strengths", () => {
    expect(
      computePlayerArchetype({
        accuracyPercent: 90,
        pingsAndReactionsSent: 7,
        teamTogetherPercent: 80,
        parallelStopsCovered: 1,
      }).key
    ).toBe("team_glue");

    expect(
      computePlayerArchetype({
        accuracyPercent: 92,
        pingsAndReactionsSent: 1,
        teamTogetherPercent: 50,
        parallelStopsCovered: 0,
      }).key
    ).toBe("precision_solver");
  });

  it("requires N >= 4 teams before claiming aggregate hunt pattern lessons", () => {
    const small = computeHuntLessons([
      { strategy: "together", usedMessaging: true, durationMinutes: 30, accuracyPercent: 90 },
      { strategy: "split_up", usedMessaging: false, durationMinutes: 20, accuracyPercent: 75 },
    ]);
    expect(small[0]?.id).toBe("early_highlights");

    const large = computeHuntLessons([
      { strategy: "split_up", usedMessaging: true, durationMinutes: 20, accuracyPercent: 88 },
      { strategy: "split_up", usedMessaging: true, durationMinutes: 22, accuracyPercent: 86 },
      { strategy: "together", usedMessaging: false, durationMinutes: 34, accuracyPercent: 78 },
      { strategy: "together", usedMessaging: false, durationMinutes: 36, accuracyPercent: 76 },
    ]);
    expect(large.some((l) => l.id === "strategy_speed")).toBe(true);
    expect(large.some((l) => l.id === "messaging_synergy")).toBe(true);
  });
});
