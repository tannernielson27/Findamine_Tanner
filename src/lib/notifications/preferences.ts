/**
 * Notification preferences (notification_preferences, migration 004): what the
 * Settings > Notifications section offers, and validation for
 * PUT /api/v1/notifications/preferences.
 *
 * Pure and dependency-free so the client bundle can import it. The type keys
 * below must match the constants the senders read (checked in tests):
 *   hunt_release / hunt_ending  -> cron/hunt-releases (in the app, and email when on)
 *   reengagement                -> cron/reengagement (in the app)
 *   privacy_checkin             -> cron/privacy-checkins (in the app)
 * Only types a sender actually honors are offered.
 *
 * Quiet hours are accepted by the API for compatibility but nothing honors
 * them yet, so Settings doesn't offer them.
 */

export const NOTICE_TYPES = {
  huntRelease: "hunt_release",
  huntEnding: "hunt_ending",
  reengagement: "reengagement",
  privacyCheckin: "privacy_checkin",
} as const;

export interface NoticeTypeOption {
  type: string;
  label: string;
  description: string;
  /** Also sent by email when email notifications are on. */
  email: boolean;
}

export const NOTICE_TYPE_OPTIONS: ReadonlyArray<NoticeTypeOption> = [
  {
    type: NOTICE_TYPES.huntRelease,
    label: "New stops open",
    description: "When a scheduled hunt you're playing opens new stops.",
    email: true,
  },
  {
    type: NOTICE_TYPES.huntEnding,
    label: "Hunt ending soon",
    description: "A day before a scheduled hunt you're playing closes.",
    email: true,
  },
  {
    type: NOTICE_TYPES.reengagement,
    label: "Come-back reminders",
    description: "A nudge when you haven't played in a few days.",
    email: false,
  },
  {
    type: NOTICE_TYPES.privacyCheckin,
    label: "Privacy check-ins",
    description: "A reminder to review who can see your profile.",
    email: false,
  },
];

/** Where the setting lives: the email footer links here. */
export const NOTIFICATION_SETTINGS_PATH = "/settings#notifications";
/** The setting's name as Settings shows it. Emails quote it. */
export const EMAIL_SETTING_LABEL = "Email notifications";

export interface NotificationPreferences {
  push_enabled: boolean;
  email_enabled: boolean;
  disabled_types: string[];
}

/** What a player has before they save anything (the column defaults). */
export const DEFAULT_PREFERENCES: NotificationPreferences = {
  push_enabled: true,
  email_enabled: false,
  disabled_types: [],
};

/** A row (or null) from the API, read defensively into known fields. */
export function normalizePreferences(raw: unknown): NotificationPreferences {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    push_enabled: typeof r.push_enabled === "boolean" ? r.push_enabled : DEFAULT_PREFERENCES.push_enabled,
    email_enabled: typeof r.email_enabled === "boolean" ? r.email_enabled : DEFAULT_PREFERENCES.email_enabled,
    disabled_types: Array.isArray(r.disabled_types)
      ? r.disabled_types.filter((t): t is string => typeof t === "string")
      : [],
  };
}

/** The mute list with `type` turned on (removed) or off (added). Never mutates. */
export function withTypeEnabled(disabled: ReadonlyArray<string>, type: string, enabled: boolean): string[] {
  const rest = disabled.filter((t) => t !== type);
  return enabled ? rest : [...rest, type];
}

export interface PreferencesUpdate {
  push_enabled?: boolean;
  email_enabled?: boolean;
  quiet_hours_start?: string | null;
  quiet_hours_end?: string | null;
  disabled_types?: string[];
}

export type ParseResult = { ok: true; value: PreferencesUpdate } | { ok: false; error: string };

const MAX_DISABLED_TYPES = 32;
const TYPE_KEY = /^[a-z][a-z0-9_]{0,63}$/;
const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
const BOOLEAN_FIELDS = ["push_enabled", "email_enabled"] as const;
const TIME_FIELDS = ["quiet_hours_start", "quiet_hours_end"] as const;
const ALLOWED = new Set<string>([...BOOLEAN_FIELDS, ...TIME_FIELDS, "disabled_types"]);

function parseDisabledTypes(value: unknown): string[] | string {
  if (!Array.isArray(value)) return "disabled_types must be a list of notification types.";
  if (value.length > MAX_DISABLED_TYPES) return `disabled_types can list at most ${MAX_DISABLED_TYPES} types.`;
  if (!value.every((t) => typeof t === "string" && TYPE_KEY.test(t))) {
    return "disabled_types has a value that isn't a notification type.";
  }
  return [...new Set(value as string[])];
}

/**
 * Validates a PUT body. Only the fields sent are changed, so a client can
 * flip one toggle without resetting the others. Unknown fields are refused.
 */
export function parsePreferencesUpdate(body: unknown): ParseResult {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, error: "Send your notification settings as a JSON object." };
  }
  const input = body as Record<string, unknown>;
  const unknown = Object.keys(input).filter((k) => !ALLOWED.has(k));
  if (unknown.length > 0) return { ok: false, error: `Unknown setting: ${unknown[0].slice(0, 40)}.` };

  const value: PreferencesUpdate = {};
  for (const key of BOOLEAN_FIELDS) {
    if (!(key in input)) continue;
    if (typeof input[key] !== "boolean") return { ok: false, error: `${key} must be true or false.` };
    value[key] = input[key] as boolean;
  }
  for (const key of TIME_FIELDS) {
    if (!(key in input)) continue;
    const t = input[key];
    if (t !== null && (typeof t !== "string" || !TIME_OF_DAY.test(t))) {
      return { ok: false, error: `${key} must be a time like 22:00, or null.` };
    }
    value[key] = t as string | null;
  }
  if ("disabled_types" in input) {
    const types = parseDisabledTypes(input.disabled_types);
    if (typeof types === "string") return { ok: false, error: types };
    value.disabled_types = types;
  }
  if (Object.keys(value).length === 0) return { ok: false, error: "No settings to change." };
  return { ok: true, value };
}
