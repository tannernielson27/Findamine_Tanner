/**
 * Answer attempts per scoring mode: one table shared by both scoring versions,
 * the answer route and the play screen, and the attempt copy the player sees.
 */
import { describe, it, expect } from "vitest";
import {
  MAX_ATTEMPTS,
  attemptStatus,
  isFinalAttempt,
  maxAttemptsFor,
  readScoringMode,
} from "@/lib/hunts/attempt-limits";
import { calculateScore } from "@/lib/services/scoring";
import { SCORING_V2, calculateScoreV2 } from "@/lib/services/scoring-v2";
import { getGrowthMindsetMessage } from "@/lib/services/scoring";

describe("attempts per scoring mode", () => {
  it("gives standard 5, binary 1, lenient 10 and mastery 99", () => {
    expect(MAX_ATTEMPTS).toEqual({ standard: 5, binary: 1, lenient: 10, mastery: 99 });
  });

  it("is the table both scoring versions use", () => {
    expect(SCORING_V2.maxAttempts).toBe(MAX_ATTEMPTS);
    for (const mode of ["standard", "binary", "lenient", "mastery"] as const) {
      const max = MAX_ATTEMPTS[mode];
      const v1 = (attemptNumber: number) =>
        calculateScore({
          isCorrect: false,
          attemptNumber,
          hintsUsed: 0,
          timeSpentSeconds: 30,
          isFirstAttempt: attemptNumber === 1,
          challengeType: "short_text",
          scoringMode: mode,
        }).feedback.canRetry;
      const v2 = (attemptNumber: number) =>
        calculateScoreV2({ isCorrect: false, attemptNumber, scoringMode: mode, startedAt: 0, answeredAt: 1000 }).feedback.canRetry;
      expect(v1(max - 1 || 1)).toBe(max > 1);
      expect(v1(max)).toBe(false);
      expect(v2(max)).toBe(false);
    }
  });

  it("reads the mode from hunt metadata, and anything else is standard", () => {
    expect(readScoringMode({ scoring_mode: "binary" })).toBe("binary");
    expect(readScoringMode({ scoring_mode: "mastery" })).toBe("mastery");
    expect(readScoringMode({ scoring_mode: "made-up" })).toBe("standard");
    expect(readScoringMode({})).toBe("standard");
    expect(readScoringMode(null)).toBe("standard");
    expect(readScoringMode(undefined)).toBe("standard");
  });

  it("gives a hunt's limit from its metadata", () => {
    expect(maxAttemptsFor({ scoring_mode: "binary" })).toBe(1);
    expect(maxAttemptsFor({ scoring_mode: "lenient" })).toBe(10);
    expect(maxAttemptsFor({ scoring_mode: "mastery" })).toBe(99);
    expect(maxAttemptsFor(null)).toBe(5);
  });

  it("ends the stop on the last attempt, and on any past it", () => {
    expect(isFinalAttempt(4, 5)).toBe(false);
    expect(isFinalAttempt(5, 5)).toBe(true);
    expect(isFinalAttempt(1, 1)).toBe(true);
    // A creator lowered the limit mid-hunt: the next answer still ends the stop.
    expect(isFinalAttempt(7, 5)).toBe(true);
  });
});

describe("attempt copy", () => {
  it("says nothing before the first answer on a hunt with several tries", () => {
    expect(attemptStatus(0, 5)).toEqual({ label: null, triesLeftText: null, warning: null });
  });

  it("counts the next attempt and the tries left after a miss", () => {
    expect(attemptStatus(1, 5)).toEqual({ label: "Attempt 2 of 5", triesLeftText: "4 tries left", warning: null });
    expect(attemptStatus(3, 5).triesLeftText).toBe("2 tries left");
  });

  it("warns before the last attempt", () => {
    expect(attemptStatus(4, 5)).toEqual({
      label: "Attempt 5 of 5",
      triesLeftText: "1 try left",
      warning: "Last try. Take your time.",
    });
    expect(attemptStatus(9, 10).warning).toBe("Last try. Take your time.");
  });

  it("warns up front on a one-try hunt", () => {
    expect(attemptStatus(0, 1)).toEqual({ label: null, triesLeftText: null, warning: "One try on this one. Make it count!" });
  });

  it("does not count on a mastery hunt, where tries are unlimited", () => {
    expect(attemptStatus(0, 99)).toEqual({ label: null, triesLeftText: null, warning: null });
    expect(attemptStatus(12, 99)).toEqual({ label: null, triesLeftText: null, warning: null });
  });

  it("says nothing once the tries are used up (the stop has ended)", () => {
    expect(attemptStatus(5, 5)).toEqual({ label: null, triesLeftText: null, warning: null });
  });
});

describe("feedback text knows the hunt's limit", () => {
  it("offers another go while tries remain", () => {
    expect(getGrowthMindsetMessage("incorrect", "adult", 1, 5).nextSteps).toBe("Give it another go.");
  });

  it("moves on after the only try on a one-try hunt", () => {
    expect(getGrowthMindsetMessage("incorrect", "adult", 1, 1).nextSteps).toBe("Let's move on. You can come back to this one.");
    expect(getGrowthMindsetMessage("incorrect", "primary", 1, 1).nextSteps).toMatch(/move on/);
  });

  it("keeps offering retries past 5 on a lenient hunt", () => {
    expect(getGrowthMindsetMessage("incorrect", "adult", 6, 10).nextSteps).toBe("Give it another go.");
  });

  it("defaults to 5 tries", () => {
    expect(getGrowthMindsetMessage("incorrect", "adult", 4).nextSteps).toBe("Give it another go.");
    expect(getGrowthMindsetMessage("incorrect", "adult", 5).nextSteps).toBe("Let's move on. You can come back to this one.");
  });
});
