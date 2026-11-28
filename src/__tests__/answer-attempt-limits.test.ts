import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { installDouble, type Row, type SupabaseDouble } from "@/__tests__/support/supabase-double";

/**
 * Wrong answers: the answer route allows as many attempts as the hunt's
 * scoring mode does (not a flat 5), and the challenge sheet shows every miss
 * with how many tries are left.
 */

const h = vi.hoisted(() => ({ user: null as null | { id: string; role: string } }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("@/lib/supabase/server", async () => {
  const m = await import("@/__tests__/support/supabase-double");
  return {
    createSupabaseServiceClient: async () => m.current().client,
    createSupabaseServerClient: async () => m.current().client,
  };
});
vi.mock("@/lib/utils/api-auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/utils/api-auth")>()),
  getAuthUser: async () => h.user,
}));
vi.mock("@/lib/utils/rate-limit", () => ({
  playLimiter: { check: async () => {} },
  generalLimiter: { check: async () => {} },
}));
vi.mock("@/lib/utils/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/services/referral", () => ({ awardReferralPoints: async () => {} }));
vi.mock("@/lib/services/privacy-notice", () => ({ recordPrivacyNotice: async () => null }));
vi.mock("@/lib/services/gamification", () => ({
  updateStreak: async () => ({ current: 1, longest: 1, justBroke: false, badgesEarned: [] }),
  evaluateBadges: async () => [],
}));
vi.mock("@/lib/utils/run-after", () => ({ runAfter: (_name: string, fn: () => unknown) => void fn() }));

import { POST as answer } from "@/app/api/v1/play/[huntId]/answer/route";
import { ChallengeSheet } from "@/components/play/challenge-sheet";
import type { StopFlow } from "@/lib/play/use-stop-flow";
import type { AnswerFeedback, Find } from "@/lib/play/play-types";

const HUNT = "hunt-1";
const SESSION = "sess-1";
const FIND = "find-1";
const MIN = 60_000;
const NOW = Date.parse("2026-11-18T18:00:00.000Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();
const playParams = { params: Promise.resolve({ huntId: HUNT }) };

function seedPlay(huntMetadata: Row, completionMetadata: Row = {}): SupabaseDouble {
  return installDouble(
    {
      hunts: [{ id: HUNT, status: "published", review_status: "approved", identity_mode: "real_name", metadata: huntMetadata }],
      play_sessions: [
        { id: SESSION, hunt_id: HUNT, user_id: "u1", status: "active", started_at: ago(30 * MIN), total_score: 0, metadata: {} },
      ],
      tasks: [{ id: "task-1", challenge_type: "short_text", content: { correct_answer: "oak" } }],
      finds: [{ id: FIND, hunt_id: HUNT, task_id: "task-1", sort_order: 0, deleted_at: null }],
      find_completions: [
        {
          id: "comp-1",
          play_session_id: SESSION,
          find_id: FIND,
          started_at: ago(5 * MIN),
          arrived_at: ago(1 * MIN),
          completed_at: null,
          hints_used: 0,
          clue_hints_used: 0,
          metadata: completionMetadata,
          created_at: ago(5 * MIN),
        },
      ],
    },
    { embeds: { finds: { tasks: { table: "tasks", localKey: "task_id" } } } }
  );
}

const submit = async (value: string) => {
  const res = await answer(
    new NextRequest("http://localhost:3000/answer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ find_id: FIND, answer: value }),
    }),
    playParams
  );
  return { status: res.status, body: await res.json() };
};

beforeEach(() => {
  h.user = { id: "u1", role: "adult" };
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("POST /play/[huntId]/answer attempt limits", () => {
  it("ends a one-try (binary) hunt's stop on the first wrong answer", async () => {
    const db = seedPlay({ scoring_mode: "binary" });
    const { body } = await submit("maple");
    expect(body).toMatchObject({ attempt: 1, max_attempts: 1, can_retry: false, is_complete: true });
    expect(body.feedback.next_steps).toBe("Let's move on. You can come back to this one.");
    expect(db.table("find_completions")[0].completed_at).not.toBeNull();
  });

  it("allows 5 tries on a standard hunt and ends the stop on the 5th", async () => {
    seedPlay({}, { attempt_count: 3 });
    const fourth = (await submit("maple")).body;
    expect(fourth).toMatchObject({ attempt: 4, max_attempts: 5, can_retry: true, is_complete: false });
    const fifth = (await submit("maple")).body;
    expect(fifth).toMatchObject({ attempt: 5, can_retry: false, is_complete: true });
  });

  it("keeps a lenient hunt's stop open past 5 wrong answers", async () => {
    const db = seedPlay({ scoring_mode: "lenient" }, { attempt_count: 5 });
    const { body } = await submit("maple");
    expect(body).toMatchObject({ attempt: 6, max_attempts: 10, can_retry: true, is_complete: false });
    expect(db.table("find_completions")[0].completed_at).toBeNull();
    expect(body.feedback.next_steps).toBe("Give it another go.");
  });

  it("keeps a mastery hunt's stop open after many misses", async () => {
    seedPlay({ scoring_mode: "mastery" }, { attempt_count: 20 });
    const { body } = await submit("maple");
    expect(body).toMatchObject({ attempt: 21, max_attempts: 99, can_retry: true, is_complete: false });
  });

  it("ends the stop, rather than refusing, when the limit was lowered after tries were used", async () => {
    seedPlay({ scoring_mode: "binary" }, { attempt_count: 3 });
    const { status, body } = await submit("maple");
    expect(status).toBe(200);
    expect(body).toMatchObject({ attempt: 4, can_retry: false, is_complete: true });
  });

  it("still completes on a right answer", async () => {
    seedPlay({ scoring_mode: "binary" });
    const { body } = await submit("oak");
    expect(body).toMatchObject({ attempt: 1, can_retry: false, is_complete: true });
    expect(body.feedback.type).toBe("correct");
  });
});

describe("ChallengeSheet feedback on a wrong answer", () => {
  const render = (el: ReturnType<typeof createElement>) =>
    renderToStaticMarkup(el).replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");

  const find: Find = {
    id: "f0",
    sort_order: 0,
    started_at: ago(5 * MIN),
    open: true,
    clue_text: "Look for the oak",
    hot_cold_enabled: false,
    scaffolding_level: null,
    reading_check: null,
    locations: null,
    tasks: { title: "Tree", challenge_type: "short_text", content: { question: "Which tree?" } },
    primers: null,
  };
  const miss: AnswerFeedback = {
    type: "incorrect",
    main: "Not quite.",
    explanation: "Take another look.",
    next_steps: "Give it another go.",
  };
  const sheet = (over: Partial<StopFlow>) => {
    const flow = {
      hints: { hintText: "", hintLevel: 0, hintRated: false, requestHint: async () => {}, rateHint: async () => {} },
      feedback: null,
      canRetry: false,
      attempt: 0,
      maxAttempts: 5,
      answer: "",
      setAnswer: () => {},
      handleSubmitAnswer: async () => {},
      submitting: false,
      loadChallenge: async () => {},
      ...over,
    } as unknown as StopFlow;
    return render(createElement(ChallengeSheet, { huntId: HUNT, stopNumber: 1, find, flow }));
  };

  it("shows no attempt count before the first answer", () => {
    const html = sheet({});
    expect(html).not.toContain("Attempt");
    expect(html).not.toContain("left");
  });

  it("shows the miss, the next attempt and the tries left", () => {
    const html = sheet({ feedback: miss, canRetry: true, attempt: 1 });
    expect(html).toContain("Not quite.");
    expect(html).toContain("Attempt 2 of 5");
    expect(html).toContain("4 tries left");
    expect(html).not.toContain("Last try");
  });

  it("warns before the last attempt", () => {
    const html = sheet({ feedback: miss, canRetry: true, attempt: 4 });
    expect(html).toContain("Attempt 5 of 5");
    expect(html).toContain("1 try left");
    expect(html).toContain("Last try. Take your time.");
  });

  it("warns up front on a one-try hunt", () => {
    expect(sheet({ maxAttempts: 1 })).toContain("One try on this one. Make it count!");
  });

  it("shows a miss even when no retry is allowed", () => {
    const html = sheet({ feedback: miss, canRetry: false, attempt: 1, maxAttempts: 1 });
    expect(html).toContain("Not quite.");
    expect(html).toContain("Take another look.");
  });

  it("shows no count on a mastery hunt", () => {
    const html = sheet({ feedback: miss, canRetry: true, attempt: 7, maxAttempts: 99 });
    expect(html).toContain("Not quite.");
    expect(html).not.toContain("Attempt");
    expect(html).not.toContain("tries left");
  });
});
