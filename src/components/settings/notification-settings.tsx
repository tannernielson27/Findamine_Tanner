"use client";

import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { PushSettings } from "@/components/native/push-settings";
import {
  EMAIL_SETTING_LABEL,
  NOTICE_TYPE_OPTIONS,
  normalizePreferences,
  withTypeEnabled,
  type NotificationPreferences,
  type PreferencesUpdate,
} from "@/lib/notifications/preferences";

const PREFS_URL = "/api/v1/notifications/preferences";

const CHECKBOX = "mt-0.5 h-4 w-4 rounded accent-brand disabled:opacity-50";

interface NotificationTogglesProps {
  prefs: NotificationPreferences;
  role: string;
  busy: boolean;
  onEmailChange: (enabled: boolean) => void;
  onTypeChange: (type: string, enabled: boolean) => void;
}

/** The toggles themselves: one per notice type, plus email (not for child accounts). */
export function NotificationToggles({ prefs, role, busy, onEmailChange, onTypeChange }: NotificationTogglesProps) {
  const isChild = role === "child";
  return (
    <div className="space-y-4">
      <fieldset className="space-y-3">
        <legend className="text-sm font-medium text-gray-700 mb-1">Tell me about</legend>
        {NOTICE_TYPE_OPTIONS.map((option) => (
          <label key={option.type} className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={!prefs.disabled_types.includes(option.type)}
              disabled={busy}
              onChange={(e) => onTypeChange(option.type, e.target.checked)}
              className={CHECKBOX}
            />
            <span>
              <span className="block text-sm font-medium text-gray-800">{option.label}</span>
              <span className="block text-xs text-gray-500">
                {option.description}
                {option.email && !isChild ? " In the app, and by email if email is on." : " In the app."}
              </span>
            </span>
          </label>
        ))}
      </fieldset>

      {isChild ? (
        <p className="text-xs text-gray-500">Notices for your account show up in the app only.</p>
      ) : (
        <label className="flex items-start gap-3 cursor-pointer border-t border-gray-100 pt-4">
          <input
            type="checkbox"
            checked={prefs.email_enabled}
            disabled={busy}
            onChange={(e) => onEmailChange(e.target.checked)}
            className={CHECKBOX}
          />
          <span>
            <span className="block text-sm font-medium text-gray-800">{EMAIL_SETTING_LABEL}</span>
            <span className="block text-xs text-gray-500">
              Also email me hunt notices you have on above. Off until you turn it on.
            </span>
          </span>
        </label>
      )}
    </div>
  );
}

async function savePreferences(update: PreferencesUpdate): Promise<NotificationPreferences> {
  const res = await fetch(PREFS_URL, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(update),
  });
  const body = (await res.json().catch(() => null)) as { preferences?: unknown; error?: unknown } | null;
  if (!res.ok) {
    throw new Error(typeof body?.error === "string" && res.status < 500 ? body.error : "Couldn't save. Try again.");
  }
  return normalizePreferences(body?.preferences);
}

/**
 * Settings > Notifications, on every platform. In the iOS app it also holds
 * the push opt-in for this device (PushSettings renders nothing elsewhere).
 */
export function NotificationSettings({ role }: { role: string }) {
  const [prefs, setPrefs] = useState<NotificationPreferences | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(PREFS_URL)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data: { preferences?: unknown }) => {
        if (!cancelled) setPrefs(normalizePreferences(data.preferences));
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  // The email footer links to /settings#notifications. The section mounts
  // after Settings loads, too late for the browser's own jump, so do it here.
  const loaded = prefs !== null;
  useEffect(() => {
    if (loaded && window.location.hash === "#notifications") {
      document.getElementById("notifications")?.scrollIntoView({ block: "start" });
    }
  }, [loaded]);

  async function apply(next: NotificationPreferences, update: PreferencesUpdate) {
    if (!prefs) return;
    const previous = prefs;
    setPrefs(next); // optimistic; rolled back below on failure
    setBusy(true);
    setMessage("");
    try {
      setPrefs(await savePreferences(update));
      setMessage("Saved.");
    } catch (err) {
      setPrefs(previous);
      setMessage(err instanceof Error ? err.message : "Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function onTypeChange(type: string, enabled: boolean) {
    if (!prefs) return;
    const disabled_types = withTypeEnabled(prefs.disabled_types, type, enabled);
    void apply({ ...prefs, disabled_types }, { disabled_types });
  }

  function onEmailChange(enabled: boolean) {
    if (!prefs) return;
    void apply({ ...prefs, email_enabled: enabled }, { email_enabled: enabled });
  }

  return (
    <section
      id="notifications"
      aria-labelledby="notifications-heading"
      className="rounded-2xl bg-white border border-gray-100 shadow-sm p-6 mt-6 space-y-4 scroll-mt-20"
    >
      <h2
        id="notifications-heading"
        className="font-[family-name:var(--font-display)] font-semibold text-gray-900 flex items-center gap-2"
      >
        <Bell className="w-4 h-4 text-brand" aria-hidden="true" />
        Notifications
      </h2>

      {prefs ? (
        <NotificationToggles
          prefs={prefs}
          role={role}
          busy={busy}
          onEmailChange={onEmailChange}
          onTypeChange={onTypeChange}
        />
      ) : loadFailed ? (
        <div>
          <p role="alert" className="text-sm text-gray-700">
            We couldn&apos;t load your notification settings.
          </p>
          <button
            type="button"
            onClick={() => {
              setLoadFailed(false);
              setAttempt((n) => n + 1);
            }}
            className="mt-2 min-h-11 rounded-xl border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
          >
            Try again
          </button>
        </div>
      ) : (
        <div className="fm-shimmer h-24 bg-gray-100 rounded-xl" aria-hidden="true" />
      )}

      <p role="status" className={`text-xs ${message === "Saved." ? "text-green-600" : "text-red-600"}`}>
        {message}
      </p>

      {/* iOS app only; renders nothing on the web, on Android and for child accounts. */}
      <PushSettings role={role} />
    </section>
  );
}
