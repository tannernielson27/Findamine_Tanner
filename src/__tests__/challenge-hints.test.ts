import { describe, it, expect } from "vitest";
import { hintLevelToRestore, nextHintLevel, revealedHintLevel, type RevealedHint } from "@/lib/play/challenge-hints";
import type { Find } from "@/lib/play/play-types";

/** The play screen's challenge-hint state after a reload (src/lib/play/use-stop-hints.ts). */

const stop = (extra: Partial<Find> = {}): Find => ({
  id: "f0",
  sort_order: 0,
  started_at: "2026-11-18T10:05:00.000Z",
  open: true,
  clue_text: "Look for the carillon",
  hot_cold_enabled: true,
  scaffolding_level: null,
  reading_check: null,
  locations: null,
  tasks: { title: "Count the bells", challenge_type: "numeric_entry", content: {} },
  primers: null,
  ...extra,
});

describe("revealedHintLevel", () => {
  it("is 0 with no stop, and 0 for a stop with no hints yet", () => {
    expect(revealedHintLevel(undefined, undefined)).toBe(0);
    expect(revealedHintLevel(stop(), undefined)).toBe(0);
  });

  it("after a reload, continues from the server's hints_used", () => {
    expect(revealedHintLevel(stop({ hints_used: 2 }), undefined)).toBe(2);
  });

  it("takes the higher of the server's count and what this screen has revealed since", () => {
    const seen: RevealedHint = { level: 3, text: "Narrow it down" };
    expect(revealedHintLevel(stop({ hints_used: 2 }), seen)).toBe(3);
    expect(revealedHintLevel(stop({ hints_used: 4 }), seen)).toBe(4);
  });
});

describe("nextHintLevel", () => {
  it("is one past the revealed level, at most 4", () => {
    expect(nextHintLevel(0)).toBe(1);
    expect(nextHintLevel(2)).toBe(3);
    expect(nextHintLevel(4)).toBe(4);
  });
});

describe("hintLevelToRestore", () => {
  it("after a reload, asks for the already-paid level so its text is shown again", () => {
    expect(hintLevelToRestore(stop({ hints_used: 2 }), undefined)).toBe(2);
  });

  it("asks again when the server is ahead of the text on screen", () => {
    expect(hintLevelToRestore(stop({ hints_used: 3 }), { level: 2, text: "Point" })).toBe(3);
  });

  it("nothing to restore when no hint was revealed", () => {
    expect(hintLevelToRestore(stop({ hints_used: 0 }), undefined)).toBeNull();
    expect(hintLevelToRestore(stop(), undefined)).toBeNull();
  });

  it("nothing to restore when the text for the revealed level is already on screen", () => {
    expect(hintLevelToRestore(stop({ hints_used: 2 }), { level: 2, text: "Point" })).toBeNull();
    expect(hintLevelToRestore(stop({ hints_used: 1 }), { level: 3, text: "Narrow" })).toBeNull();
  });

  it("waits for the challenge: none for an unstarted stop or one whose challenge is still held back", () => {
    expect(hintLevelToRestore(stop({ hints_used: 2, started_at: null }), undefined)).toBeNull();
    expect(hintLevelToRestore(stop({ hints_used: 2, tasks: null, challenge_pending: true }), undefined)).toBeNull();
  });

  it("no stop, nothing to restore", () => {
    expect(hintLevelToRestore(undefined, undefined)).toBeNull();
  });
});
