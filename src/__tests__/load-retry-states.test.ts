/**
 * Failed loads show an error with a "Try again" button instead of an empty
 * or zeroed screen: the leaderboard, the profile tab and Explore.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const board = vi.hoisted(() => ({
  state: { data: null as unknown, loading: false, failed: false, retry: () => {} },
}));
vi.mock("@/lib/social/use-live-board", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/social/use-live-board")>();
  return { ...actual, useLiveBoard: () => board.state };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }) }));

import Leaderboard from "@/components/social/leaderboard";
import { liveBoardView } from "@/lib/social/use-live-board";
import { LoadError } from "@/components/ui/load-error";
import { ExploreLoadError } from "@/components/explore/explore-load-error";
import { ProfileLoadError, StatsLoadError } from "@/app/(app)/dashboard/profile/profile-load-error";

function render(el: ReturnType<typeof createElement>): string {
  return renderToStaticMarkup(el).replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
}

const noop = () => {};

describe("liveBoardView", () => {
  const TOPIC = "leaderboard:global";

  it("is loading until the first load for this board finishes", () => {
    expect(liveBoardView(null, TOPIC)).toEqual({ data: null, loading: true, failed: false });
    expect(liveBoardView({ topic: "leaderboard:other", data: { n: 1 } }, TOPIC)).toEqual({
      data: null,
      loading: true,
      failed: false,
    });
  });

  it("reports a failed first load instead of an empty board", () => {
    expect(liveBoardView({ topic: TOPIC, data: null }, TOPIC)).toEqual({ data: null, loading: false, failed: true });
  });

  it("is not failed once a board has loaded", () => {
    expect(liveBoardView({ topic: TOPIC, data: { entries: [] } }, TOPIC)).toEqual({
      data: { entries: [] },
      loading: false,
      failed: false,
    });
  });
});

describe("Leaderboard", () => {
  beforeEach(() => {
    board.state = { data: null, loading: false, failed: false, retry: noop };
  });

  it("shows an error with Try again when the first load failed, not 'No scores yet'", () => {
    board.state = { data: null, loading: false, failed: true, retry: noop };
    const html = render(createElement(Leaderboard, {}));
    expect(html).toContain('role="alert"');
    expect(html).toContain("We couldn't load the leaderboard");
    expect(html).toContain("Try again");
    expect(html).not.toContain("No scores yet");
    expect(html).not.toContain("Be the first explorer!");
  });

  it("still says 'No scores yet' when the board loaded and is empty", () => {
    board.state = {
      data: { entries: [], viewerId: null, me: null, askedRealNames: false, realNames: false },
      loading: false,
      failed: false,
      retry: noop,
    };
    const html = render(createElement(Leaderboard, {}));
    expect(html).toContain("No scores yet");
    expect(html).not.toContain("Try again");
  });
});

describe("LoadError", () => {
  it("is an alert with the message and a Try again button", () => {
    const html = render(createElement(LoadError, { message: "We couldn't load this.", onRetry: noop }));
    expect(html).toContain('role="alert"');
    expect(html).toContain("We couldn't load this.");
    expect(html).toMatch(/<button[^>]*type="button"[^>]*>Try again<\/button>/);
  });

  it("disables the button and says so while a retry is running", () => {
    const html = render(createElement(LoadError, { message: "x", onRetry: noop, retrying: true }));
    expect(html).toContain("disabled");
    expect(html).toContain("Trying again…");
  });
});

describe("Explore load error", () => {
  it("offers Try again", () => {
    const html = render(createElement(ExploreLoadError, {}));
    expect(html).toContain('role="alert"');
    expect(html).toContain("We couldn't load hunts right now.");
    expect(html).toContain("Try again");
  });
});

describe("Profile load errors", () => {
  it("offers Try again when the profile failed to load", () => {
    const html = render(createElement(ProfileLoadError, { onRetry: noop }));
    expect(html).toContain("We couldn't load your profile.");
    expect(html).toContain("Try again");
    expect(html).not.toContain("in a moment");
  });

  it("says the stats failed instead of showing zeros", () => {
    const html = render(createElement(StatsLoadError, { onRetry: noop }));
    expect(html).toContain("We couldn't load your stats.");
    expect(html).toContain("Try again");
  });
});
