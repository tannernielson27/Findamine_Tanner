import { describe, it, expect } from "vitest";
import { RESET_CHIPS, evaluateMessageTone } from "@/lib/social/teammate-coach";
import {
  PRESET_SHOUTOUTS,
  computeCoopFinishBonus,
  computeSharedMilestoneProgress,
  computeTeamSpiritPoints,
  isAllowedShoutout,
} from "@/lib/social/cohesion";

describe("Phase B Teammate Coach & Repair", () => {
  it("allows friendly or neutral messages without coaching", () => {
    expect(evaluateMessageTone("Heading toward the fountain now!")).toEqual({ status: "ok" });
    expect(evaluateMessageTone("Great clue, we got it!")).toEqual({ status: "ok" });
    expect(evaluateMessageTone("")).toEqual({ status: "ok" });
  });

  it("coaches borderline impatient, blaming, bossy, or dismissive messages with alternatives", () => {
    const impatient = evaluateMessageTone("Why are you guys taking forever, hurry up");
    expect(impatient.status).toBe("coach");
    expect(impatient.category).toBe("impatience");
    expect(impatient.alternatives?.length).toBeGreaterThanOrEqual(2);

    const blame = evaluateMessageTone("That was your fault we missed it");
    expect(blame.status).toBe("coach");
    expect(blame.category).toBe("blame");

    const bossy = evaluateMessageTone("Just listen to me and do what I say");
    expect(bossy.status).toBe("coach");
    expect(bossy.category).toBe("bossy");

    const dismissive = evaluateMessageTone("That idea is stupid");
    expect(dismissive.status).toBe("coach");
    expect(dismissive.category).toBe("dismissive");
  });

  it("provides preset repair reset chips", () => {
    expect(RESET_CHIPS.length).toBeGreaterThanOrEqual(3);
  });
});

describe("Phase C Cooperative Competition & Shout-Outs", () => {
  it("validates preset shoutout keys", () => {
    for (const s of PRESET_SHOUTOUTS) {
      expect(isAllowedShoutout(s.key)).toBe(true);
    }
    expect(isAllowedShoutout("mean_note")).toBe(false);
  });

  it("enforces anti-spam caps and clean-play bonus in Team Spirit scoring", () => {
    const capped = computeTeamSpiritPoints({
      uniqueCluesPinged: 50,
      helpfulReactionsCount: 100,
      shoutoutsGivenOrReceived: 20,
      acceptedPact: true,
      cleanPlayIntact: true,
    });
    // maxCluePingBonusPerHunt (10) + maxReactionPointsPerHunt (5) + 3*3 (9) + pact (2) + cleanPlay (5) = 31
    expect(capped).toBe(31);

    const brokenStreak = computeTeamSpiritPoints({
      uniqueCluesPinged: 2,
      helpfulReactionsCount: 2,
      shoutoutsGivenOrReceived: 0,
      acceptedPact: true,
      cleanPlayIntact: false,
    });
    expect(brokenStreak).toBe(4 + 2 + 2);
  });

  it("rewards cooperative multi-member teams over solo play", () => {
    expect(
      computeCoopFinishBonus({
        activeMemberCount: 1,
        contributingMemberCount: 1,
        allMembersFinished: true,
      })
    ).toBe(0);

    expect(
      computeCoopFinishBonus({
        activeMemberCount: 4,
        contributingMemberCount: 4,
        allMembersFinished: true,
      })
    ).toBe(50);

    expect(
      computeCoopFinishBonus({
        activeMemberCount: 4,
        contributingMemberCount: 2,
        allMembersFinished: false,
      })
    ).toBe(13);
  });

  it("computes shared Club/Class community milestone progress", () => {
    expect(computeSharedMilestoneProgress([120, 180, 100], 500)).toEqual({
      totalPoints: 400,
      goalPoints: 500,
      percent: 80,
      unlocked: false,
    });
    expect(computeSharedMilestoneProgress([300, 250], 500)).toEqual({
      totalPoints: 550,
      goalPoints: 500,
      percent: 100,
      unlocked: true,
    });
  });
});
