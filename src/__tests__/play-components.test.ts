/**
 * Render-in-isolation checks for the rebuilt play screen. Headless browsers
 * can't start a hunt (bot guard), so these static renders are the sanity
 * check for the new components' structure, copy and states.
 */
import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));

import HotColdMeter from "@/components/play/hot-cold-meter";
import { ProximityPanel } from "@/components/play/proximity-panel";
import { MultipleChoice } from "@/components/play/challenge/multiple-choice";
import { ClueCard } from "@/components/play/clue-card";
import { PlayHud } from "@/components/play/play-hud";
import { PlaySheet } from "@/components/play/play-sheet";
import { PrimeStep, ReadyGate } from "@/components/play/steps/prime-step";
import { StopResults } from "@/components/play/stop-results";
import { HuntSummary } from "@/components/play/hunt-summary";
import { PlayEmpty, PlayLoadError } from "@/components/play/play-states";
import { GpsBanners } from "@/components/play/play-banners";
import { SAFETY_REMINDER } from "@/lib/play/safety";
import type { StopHints } from "@/lib/play/use-stop-hints";

function render(el: ReturnType<typeof createElement>): string {
  return renderToStaticMarkup(el)
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&");
}

const noop = () => {};
const asyncNoop = async () => {};

const hints: StopHints = {
  clueHintText: "",
  clueHintLevel: 0,
  clueHintTotal: 0,
  clueHintsUnavailable: false,
  canRequestClueHint: true,
  requestClueHint: asyncNoop,
  hintText: "",
  hintLevel: 0,
  hintRated: false,
  requestHint: asyncNoop,
  rateHint: asyncNoop,
  resetHints: noop,
};

describe("HotColdMeter", () => {
  it("draws five proximity steps and a ringed marker at the zone's position", () => {
    const html = render(createElement(HotColdMeter, { level: 4, markerPercent: 70 }));
    for (const n of [1, 2, 3, 4, 5]) expect(html).toContain(`bg-proximity-${n}`);
    expect(html).toContain("translateX(70%)");
    expect(html).toContain("border-ink");
    expect(html).not.toContain("fm-burning-pulse");
  });

  it("keeps the burning heartbeat on the marker", () => {
    expect(render(createElement(HotColdMeter, { level: 5, markerPercent: 90 }))).toContain("fm-burning-pulse");
  });

  it("places the marker anywhere along the scale, moved by a transform that reduced motion switches off", () => {
    const html = render(createElement(HotColdMeter, { level: 2, markerPercent: 37.4 }));
    expect(html).toContain("translateX(37.4%)");
    expect(html).toContain("transition-transform");
    expect(html).toContain("motion-reduce:transition-none");
    // Position is a transform only: no layout properties are animated.
    expect(html).not.toMatch(/style="[^"]*(left|margin|width)\s*:/);
  });
});

describe("ProximityPanel", () => {
  const hotCold = { zone: "warm", color: "#22C55E", label: "Getting warmer!", emoji: "", distanceLabel: "120m" };

  it("shows the distance in big numerals, the plain label and a north-up arrow", () => {
    const html = render(
      createElement(ProximityPanel, {
        hotCold,
        gpsStatus: "active",
        userPos: { lat: 40.25, lng: -111.65 },
        target: { lat: 40.26, lng: -111.64 },
      })
    );
    expect(html).toContain("text-[64px]");
    expect(html).toContain("tabular-nums");
    expect(html).toMatch(/>120<span[^>]*>m<\/span>/);
    expect(html).toContain("Getting warmer");
    expect(html).toMatch(/rotate\(\d+deg\)/);
    expect(html).toContain('aria-live="polite"');
  });

  it("moves the marker to the server's position, and to the zone's centre when there is none", () => {
    const props = { gpsStatus: "active" as const, userPos: null, target: null };
    const scaled = render(createElement(ProximityPanel, { ...props, hotCold: { ...hotCold, markerPercent: 47.5 } }));
    expect(scaled).toContain("translateX(47.5%)");
    expect(scaled).toContain("Getting warmer");
    expect(render(createElement(ProximityPanel, { ...props, hotCold }))).toContain("translateX(50%)");
  });

  it("doesn't rotate (fake) an arrow without a position", () => {
    const html = render(createElement(ProximityPanel, { hotCold, gpsStatus: "active", userPos: null, target: null }));
    expect(html).not.toMatch(/rotate\(/);
  });

  it("says it is finding the player while waiting, and stays honest when hot/cold is off", () => {
    expect(render(createElement(ProximityPanel, { hotCold: null, gpsStatus: "waiting", userPos: null, target: null }))).toContain(
      "Finding your location"
    );
    expect(render(createElement(ProximityPanel, { hotCold: null, gpsStatus: "active", userPos: null, target: null }))).toContain(
      "We'll tell you when you arrive"
    );
  });
});

describe("GpsBanners", () => {
  it("is inline and offers a retry when the signal is lost", () => {
    const html = render(createElement(GpsBanners, { gpsStatus: "timeout", accuracy: null, onRetry: noop }));
    expect(html).toContain("Move into open sky");
    expect(html).toContain("Retry");
    expect(html).not.toContain("fixed");
  });

  it("reports rough accuracy in metres", () => {
    expect(render(createElement(GpsBanners, { gpsStatus: "active", accuracy: 41.6, onRetry: noop }))).toContain("GPS ±42 m");
    expect(render(createElement(GpsBanners, { gpsStatus: "active", accuracy: 8, onRetry: noop }))).toBe("");
  });

  it("points to the manual check-in when location is denied", () => {
    expect(render(createElement(GpsBanners, { gpsStatus: "denied", accuracy: null, onRetry: noop }))).toContain(
      "tap I'm here when you reach the stop"
    );
  });
});

describe("MultipleChoice", () => {
  const content = { question: "What year is on the plaque?", options: ["1912", "1927"] };

  it("says what's missing until an answer is picked", () => {
    const html = render(createElement(MultipleChoice, { content, answer: "", onAnswerChange: noop, onSubmit: noop }));
    expect(html).toContain("Pick an answer");
    expect(html).toContain("disabled");
    expect(html).toContain("min-h-[60px]");
    expect(html).toContain('role="radiogroup"');
  });

  it("marks the selected option and enables Submit answer", () => {
    const html = render(createElement(MultipleChoice, { content, answer: "1927", onAnswerChange: noop, onSubmit: noop }));
    expect(html).toContain('aria-checked="true"');
    expect(html).toContain("Submit answer");
  });

  it("can leave the question to the sheet heading", () => {
    const html = render(
      createElement(MultipleChoice, { content, answer: "", onAnswerChange: noop, onSubmit: noop, showQuestion: false })
    );
    expect(html).not.toContain("<p class=\"mb-3 text-lg text-ink\">What year");
  });
});

describe("ClueCard", () => {
  it("shows the CLUE label, the clue, and the unchanged safety reminder while navigating", () => {
    const html = render(
      createElement(ClueCard, { clue: "Head toward the bell tower.", placeName: null, hints, showSafetyReminder: true })
    );
    expect(html).toContain("CLUE");
    expect(html).toContain("text-on-ink-accent");
    expect(html).toContain("Head toward the bell tower.");
    expect(html).toContain(SAFETY_REMINDER);
  });
});

describe("ready step (issue #16: nothing about the stop before the player starts it)", () => {
  it("a stop without a primer gets a neutral gate: the stop number and I'm ready", () => {
    const html = render(createElement(ReadyGate, { stopNumber: 2, open: true, onReady: noop }));
    expect(html).toContain("Ready for stop 2?");
    expect(html).toContain(">I'm ready<");
    expect(html).toContain('aria-label="Stop 2: ready to start"');
    // No clue card, place line, distance or meter on the gate.
    expect(html).not.toContain("CLUE");
    expect(html).not.toContain("Heading to");
    expect(html).not.toContain("bg-proximity-");
  });

  it("waits, with a retry, while the next stop is still being fetched", () => {
    const html = render(createElement(ReadyGate, { stopNumber: 3, open: false, onReady: noop }));
    expect(html).toContain("Getting this stop ready");
    expect(html).toContain(">Try again<");
    expect(html).not.toContain(">I'm ready<");
  });

  it("one tap is enough: the button is disabled while the stop is starting", () => {
    const gate = render(createElement(ReadyGate, { stopNumber: 2, open: true, onReady: noop, busy: true }));
    expect(gate).toContain("disabled");
    expect(gate).toContain("Starting…");
    const primer = render(
      createElement(PrimeStep, { stopNumber: 1, primer: { title: "Bells", content: { text: "Bells are tuned by size." } }, onReady: noop, busy: true })
    );
    expect(primer).toContain("disabled");
    expect(primer).toContain("Starting…");
  });

  it("the primer still comes before the start, ending in I'm ready", () => {
    const html = render(
      createElement(PrimeStep, { stopNumber: 1, primer: { title: "Bells", content: { text: "Bells are tuned by size." } }, onReady: noop })
    );
    expect(html).toContain("Stop 1 · Before you start");
    expect(html).toContain("Bells");
    expect(html).toContain(">I'm ready<");
  });
});

describe("PlayHud", () => {
  it("has a pause link home, the stop count and a costed hint button", () => {
    const html = render(
      createElement(PlayHud, {
        stopNumber: 3,
        totalStops: 7,
        completedStops: 2,
        hint: { available: true, onRequest: noop },
        more: { onPrevious: noop, reportTargetId: "f3", resetKey: "f3:clue" },
      })
    );
    expect(html).toContain('href="/dashboard"');
    expect(html).toContain('aria-label="Pause hunt"');
    expect(html).toContain("Stop 3 of 7");
    expect(html).toContain("costs 2 points");
    // Previous stop and Report a problem live behind "More" at every step.
    expect(html).toMatch(/aria-label="More options"[^>]*aria-expanded="false"|aria-expanded="false"[^>]*aria-label="More options"/);
    expect(html).not.toContain("Shuffled");
  });

  it("marks a shuffled hunt next to the stop count", () => {
    const html = render(
      createElement(PlayHud, {
        stopNumber: 1,
        totalStops: 4,
        completedStops: 0,
        shuffled: true,
        hint: null,
        more: { onPrevious: null, reportTargetId: "f1", resetKey: "f1:clue" },
      })
    );
    expect(html).toContain("Stop 1 of 4");
    expect(html).toContain("Shuffled");
    expect(html).toContain("random order for each player");
  });
});

describe("PlaySheet", () => {
  it("is non-modal: no backdrop over the HUD, focusable, and clears the HUD", () => {
    const html = render(createElement(PlaySheet, { label: "Stop 1 challenge", topDvh: 24 }, "Body"));
    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="Stop 1 challenge"');
    expect(html).not.toContain("aria-modal");
    expect(html).not.toContain("bg-ink/40");
    expect(html).not.toContain("fixed inset-0");
    expect(html).toContain('tabindex="-1"');
    expect(html).toContain("max(calc(88px + env(safe-area-inset-top)), 24dvh)");
  });
});

describe("StopResults", () => {
  const base = {
    huntId: "h1",
    findId: "f1",
    stopNumber: 3,
    totalStops: 7,
    completedStops: 3,
    isLastStop: false,
    score: 30,
    hideScores: false,
    feedback: { type: "correct", main: "Nice!", explanation: "The plaque says 1927.", next_steps: "Keep going." },
    breakdown: { correctness: 20, masteryBonus: 5, completion: 5, hintPenalty: 0 },
    alreadyCompleted: true,
    error: null,
    noticeVisible: false,
    uploadingPhoto: false,
    finishing: false,
    onPhoto: asyncNoop,
    onSkipPhoto: noop,
    onNext: noop,
    onFinish: noop,
    onPrevious: noop,
    onDismissError: noop,
    onError: noop,
  };

  it("celebrates on juniper with the server's feedback and the next stop", () => {
    const html = render(createElement(StopResults, { ...base, phase: "feedback" as const }));
    expect(html).toContain("bg-juniper-deep");
    expect(html).toContain("STOP 3 COMPLETE");
    expect(html).toContain("text-[80px]");
    expect(html).toContain("The plaque says 1927.");
    expect(html).toContain("3 of 7 stops done");
    expect(html).toContain("Head to stop 4");
    expect(html).toContain("Take a break");
  });

  it("offers the optional geo-selfie first", () => {
    const html = render(createElement(StopResults, { ...base, phase: "capture" as const }));
    expect(html).toContain("Take a geo-selfie");
    expect(html).toContain("Skip photo");
    expect(html).not.toContain("Head to stop");
  });

  it("finishes the hunt from the last stop, and hides points for anxiety-sensitive hunts", () => {
    const html = render(createElement(StopResults, { ...base, phase: "feedback" as const, isLastStop: true, hideScores: true }));
    expect(html).toContain("Finish hunt");
    expect(html).toContain("Complete!");
    expect(html).not.toContain("text-[80px]");
  });

  it("keeps its buttons clear of the privacy notice toast", () => {
    const html = render(createElement(StopResults, { ...base, phase: "feedback" as const, noticeVisible: true }));
    expect(html).toContain("pb-[calc(152px+env(safe-area-inset-bottom))]");
  });
});

describe("HuntSummary and system states", () => {
  it("ends with Back to Home and a Find another hunt link to /browse", () => {
    const html = render(
      createElement(HuntSummary, {
        summary: { totalScore: 210, findsCompleted: 7, totalFinds: 7, startedAt: "2026-10-21T10:00:00Z", completedAt: "2026-10-21T10:42:00Z" },
        totalStops: 7,
        hideScores: false,
      })
    );
    expect(html).toContain("You finished all 7 stops");
    expect(html).toContain("42m");
    expect(html).toContain('href="/browse"');
    expect(html).toContain("Find another hunt");
  });

  const partSummary = { totalScore: 340, findsCompleted: 3, totalFinds: 5, startedAt: "2026-10-21T10:00:00Z", completedAt: "2026-10-21T10:30:00Z" };

  it("shows the points total when the hunt shows scores", () => {
    const html = render(createElement(HuntSummary, { summary: { ...partSummary, findsCompleted: 5 }, totalStops: 5, hideScores: false }));
    expect(html).toContain("total points");
    expect(html).toContain("340");
  });

  it("hides the points total on a hunt that hides scores", () => {
    const html = render(createElement(HuntSummary, { summary: { ...partSummary, findsCompleted: 5 }, totalStops: 5, hideScores: true }));
    expect(html).not.toContain("total points");
    expect(html).not.toContain("340");
    expect(html).toContain("You finished all 5 stops");
    expect(html).toContain("5/5");
  });

  it("says how many stops were found when the hunt ended with stops left", () => {
    const html = render(createElement(HuntSummary, { summary: partSummary, totalStops: 5, hideScores: false }));
    expect(html).toContain("You found 3 of 5 stops");
    expect(html).not.toContain("You finished all");
    expect(html).not.toContain("HUNT COMPLETE");
    expect(html).toContain("HUNT OVER");
    expect(html).toContain("3/5");
  });

  it("uses the singular for a one-stop count", () => {
    const html = render(createElement(HuntSummary, { summary: { ...partSummary, findsCompleted: 1, totalFinds: 1 }, totalStops: 1, hideScores: false }));
    expect(html).toContain("You finished the 1 stop");
  });

  it("a failed start shows the reason and a retry, not 'no stops'", () => {
    const html = render(createElement(PlayLoadError, { message: "Hunt not found or not available", onRetry: noop }));
    expect(html).toContain("We couldn't start this hunt");
    expect(html).toContain("Hunt not found or not available");
    expect(html).toContain("Try again");
    expect(html).not.toContain("no stops");
  });

  it("the empty state explains and gives one action", () => {
    const html = render(createElement(PlayEmpty));
    expect(html).toContain("This hunt has no stops yet");
    expect(html).toContain('href="/browse"');
  });
});
