/**
 * Settings > Notifications: the options offered, PUT validation, the route's
 * partial-update and child-account rules, the email footer, and the toggles.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { installDouble, type SupabaseDouble } from "@/__tests__/support/supabase-double";

const h = vi.hoisted(() => ({ user: null as null | { id: string; role: string } }));

vi.mock("@/lib/supabase/server", async () => {
  const m = await import("@/__tests__/support/supabase-double");
  const client = async () => m.current().client;
  return { createSupabaseServiceClient: client, createSupabaseServerClient: client };
});
vi.mock("@/lib/utils/api-auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/utils/api-auth")>()),
  getAuthUser: async () => h.user,
}));
vi.mock("@/lib/utils/rate-limit", () => ({ generalLimiter: { check: async () => {} } }));

import {
  DEFAULT_PREFERENCES,
  EMAIL_SETTING_LABEL,
  NOTICE_TYPES,
  NOTICE_TYPE_OPTIONS,
  NOTIFICATION_SETTINGS_PATH,
  normalizePreferences,
  parsePreferencesUpdate,
  withTypeEnabled,
} from "@/lib/notifications/preferences";
import { HUNT_ENDING_TYPE, HUNT_RELEASE_TYPE, noticeEmailHtml, releaseMessage } from "@/lib/services/hunt-schedule-notices";
import { REENGAGEMENT_TYPE } from "@/lib/services/reengagement";
import { PRIVACY_CHECKIN_TYPE } from "@/lib/services/privacy-checkin";
import { GET, PUT } from "@/app/api/v1/notifications/preferences/route";
import { NotificationToggles } from "@/components/settings/notification-settings";

const ALICE = "11111111-aaaa-4aaa-8aaa-111111111111";
const URL_ = "https://findamine.test/api/v1/notifications/preferences";

function put(body: unknown): NextRequest {
  return new NextRequest(URL_, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

let db: SupabaseDouble;

beforeEach(() => {
  h.user = { id: ALICE, role: "adult" };
  db = installDouble({ notification_preferences: [] }, { unique: { notification_preferences: [["user_id"]] } });
});

describe("offered notice types", () => {
  it("match the keys the senders read", () => {
    expect(NOTICE_TYPES.huntRelease).toBe(HUNT_RELEASE_TYPE);
    expect(NOTICE_TYPES.huntEnding).toBe(HUNT_ENDING_TYPE);
    expect(NOTICE_TYPES.reengagement).toBe(REENGAGEMENT_TYPE);
    expect(NOTICE_TYPES.privacyCheckin).toBe(PRIVACY_CHECKIN_TYPE);
  });

  it("offers each type once, and only hunt notices go by email", () => {
    const types = NOTICE_TYPE_OPTIONS.map((o) => o.type);
    expect(new Set(types).size).toBe(types.length);
    expect(NOTICE_TYPE_OPTIONS.filter((o) => o.email).map((o) => o.type)).toEqual([HUNT_RELEASE_TYPE, HUNT_ENDING_TYPE]);
  });

  it("does not offer privacy check-ins: their cadence is a study manipulation", () => {
    expect(NOTICE_TYPE_OPTIONS.map((o) => o.type)).not.toContain(PRIVACY_CHECKIN_TYPE);
  });
});

describe("parsePreferencesUpdate", () => {
  it("accepts a single toggle", () => {
    expect(parsePreferencesUpdate({ email_enabled: true })).toEqual({ ok: true, value: { email_enabled: true } });
  });

  it("dedupes the mute list", () => {
    const r = parsePreferencesUpdate({ disabled_types: ["reengagement", "reengagement", "hunt_release"] });
    expect(r).toEqual({ ok: true, value: { disabled_types: ["reengagement", "hunt_release"] } });
  });

  it("accepts quiet hours as HH:MM or null", () => {
    expect(parsePreferencesUpdate({ quiet_hours_start: "22:00", quiet_hours_end: null }).ok).toBe(true);
    expect(parsePreferencesUpdate({ quiet_hours_start: "25:00" }).ok).toBe(false);
  });

  it.each([
    [null],
    ["email_enabled=true"],
    [[true]],
    [{}],
    [{ email_enabled: "yes" }],
    [{ push_enabled: 1 }],
    [{ disabled_types: "reengagement" }],
    [{ disabled_types: ["Bad Type"] }],
    [{ disabled_types: [42] }],
    [{ disabled_types: Array.from({ length: 33 }, (_, i) => `t${i}`) }],
    [{ user_id: "someone-else" }],
    [{ email_enabled: true, role: "admin" }],
  ])("refuses %j", (body) => {
    expect(parsePreferencesUpdate(body).ok).toBe(false);
  });
});

describe("helpers", () => {
  it("withTypeEnabled adds and removes without mutating", () => {
    const before = ["reengagement"];
    expect(withTypeEnabled(before, "hunt_release", false)).toEqual(["reengagement", "hunt_release"]);
    expect(withTypeEnabled(before, "reengagement", true)).toEqual([]);
    expect(withTypeEnabled(before, "reengagement", false)).toEqual(["reengagement"]);
    expect(before).toEqual(["reengagement"]);
  });

  it("normalizePreferences falls back to the column defaults", () => {
    expect(normalizePreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(normalizePreferences({ email_enabled: true, disabled_types: ["x", 3], push_enabled: null })).toEqual({
      push_enabled: true,
      email_enabled: true,
      disabled_types: ["x"],
    });
  });
});

describe("GET /api/v1/notifications/preferences", () => {
  it("needs a session", async () => {
    h.user = null;
    expect((await GET(new NextRequest(URL_))).status).toBe(401);
  });

  it("returns the defaults before anything is saved: email is off", async () => {
    const body = await (await GET(new NextRequest(URL_))).json();
    expect(body.preferences).toMatchObject({ push_enabled: true, email_enabled: false, disabled_types: [] });
  });
});

describe("PUT /api/v1/notifications/preferences", () => {
  it("needs a session", async () => {
    h.user = null;
    expect((await PUT(put({ email_enabled: true }))).status).toBe(401);
  });

  it("refuses an invalid body with 400 and writes nothing", async () => {
    expect((await PUT(put({ email_enabled: "on" }))).status).toBe(400);
    expect((await PUT(put("not json"))).status).toBe(400);
    expect(db.table("notification_preferences")).toHaveLength(0);
  });

  it("turns email on for the caller only", async () => {
    const res = await PUT(put({ email_enabled: true }));
    expect(res.status).toBe(200);
    const rows = db.table("notification_preferences");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ user_id: ALICE, email_enabled: true });
  });

  it("changes only the fields sent, keeping the rest", async () => {
    db = installDouble(
      {
        notification_preferences: [
          { id: "p1", user_id: ALICE, push_enabled: false, email_enabled: true, disabled_types: ["reengagement"], quiet_hours_start: "22:00:00" },
        ],
      },
      { unique: { notification_preferences: [["user_id"]] } }
    );
    await PUT(put({ disabled_types: ["hunt_ending"] }));
    expect(db.table("notification_preferences")[0]).toMatchObject({
      push_enabled: false,
      email_enabled: true,
      disabled_types: ["hunt_ending"],
      quiet_hours_start: "22:00:00",
    });
  });

  it("never turns email on for a child account", async () => {
    h.user = { id: ALICE, role: "child" };
    expect((await PUT(put({ email_enabled: true }))).status).toBe(403);
    expect(db.table("notification_preferences")).toHaveLength(0);
  });

  it("still lets a child account mute notices and keep email off", async () => {
    h.user = { id: ALICE, role: "child" };
    expect((await PUT(put({ email_enabled: false, disabled_types: ["reengagement"] }))).status).toBe(200);
  });

  it("refuses a request from an untrusted site", async () => {
    const req = new NextRequest(URL_, {
      method: "PUT",
      headers: { "Content-Type": "application/json", origin: "https://evil.example" },
      body: JSON.stringify({ email_enabled: true }),
    });
    expect((await PUT(req)).status).toBe(403);
  });
});

describe("notice email footer", () => {
  it("names the real setting and links to it", () => {
    const html = noticeEmailHtml(releaseMessage("Hunt", 1), "https://example.test/play/h1", "https://example.test/settings#notifications");
    expect(html).toContain(EMAIL_SETTING_LABEL);
    expect(html).toContain("Settings");
    expect(html).toContain('href="https://example.test/settings#notifications"');
    expect(NOTIFICATION_SETTINGS_PATH).toBe("/settings#notifications");
  });
});

describe("NotificationToggles", () => {
  const noop = () => {};
  const render = (role: string, prefs = DEFAULT_PREFERENCES) =>
    renderToStaticMarkup(
      createElement(NotificationToggles, { prefs, role, busy: false, onEmailChange: noop, onTypeChange: noop })
    );

  it("offers email and every type, all types on and email off by default", () => {
    const html = render("adult");
    expect(html).toContain(EMAIL_SETTING_LABEL);
    for (const o of NOTICE_TYPE_OPTIONS) expect(html).toContain(o.label);
    // Every type checkbox checked, the email one not.
    expect(html.match(/checked=""/g)?.length).toBe(NOTICE_TYPE_OPTIONS.length);
  });

  it("shows a muted type unchecked", () => {
    const html = render("adult", { ...DEFAULT_PREFERENCES, email_enabled: true, disabled_types: [REENGAGEMENT_TYPE] });
    expect(html.match(/checked=""/g)?.length).toBe(NOTICE_TYPE_OPTIONS.length);
  });

  it("has no email toggle for child accounts", () => {
    const html = render("child");
    expect(html).not.toContain(`>${EMAIL_SETTING_LABEL}<`);
    for (const o of NOTICE_TYPE_OPTIONS) expect(html).toContain(o.label);
  });
});
