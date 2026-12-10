"use client";

import { useState } from "react";
import { Award } from "lucide-react";
import { PRESET_SHOUTOUTS, type ShoutoutKey } from "@/lib/social/cohesion";

export interface DebriefTeammate {
  id: string;
  label: string;
}

interface TeamDebriefCardProps {
  teamId: string;
  teammates: readonly DebriefTeammate[];
  cluesSolvedTogether: number;
  teamSpiritPoints: number;
  coopBonusPoints: number;
}

export default function TeamDebriefCard({
  teamId,
  teammates,
  cluesSolvedTogether,
  teamSpiritPoints,
  coopBonusPoints,
}: TeamDebriefCardProps) {
  const [selectedTeammate, setSelectedTeammate] = useState(teammates[0]?.id ?? "");
  const [sentMessage, setSentMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [sending, setSending] = useState(false);

  const handleSendShoutout = async (shoutoutKey: ShoutoutKey) => {
    if (!selectedTeammate || sending) return;
    setSending(true);
    setSentMessage("");
    setErrorMessage("");
    try {
      const res = await fetch(`/api/v1/teams/${teamId}/shoutouts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to_user_id: selectedTeammate,
          shoutout_key: shoutoutKey,
        }),
      });
      if (res.ok) {
        const spec = PRESET_SHOUTOUTS.find((s) => s.key === shoutoutKey);
        const mate = teammates.find((t) => t.id === selectedTeammate);
        setSentMessage(`Sent "${spec?.label ?? ""}" to ${mate?.label ?? "teammate"}!`);
      } else {
        setErrorMessage("Couldn't send that shout-out. Try again.");
      }
    } catch {
      setErrorMessage("Couldn't send that shout-out. Try again.");
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Award className="h-5 w-5 text-emerald-800" aria-hidden="true" />
        <h3 className="text-sm font-semibold text-emerald-950">Team Debrief &amp; Shout-Outs</h3>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-white p-2 border border-emerald-200">
          <p className="text-base font-bold text-gray-900">{cluesSolvedTogether}</p>
          <p className="text-xs text-gray-700">Clues together</p>
        </div>
        <div className="rounded-lg bg-white p-2 border border-emerald-200">
          <p className="text-base font-bold text-emerald-800">+{teamSpiritPoints}</p>
          <p className="text-xs text-gray-700">Team Spirit</p>
        </div>
        <div className="rounded-lg bg-white p-2 border border-emerald-200">
          <p className="text-base font-bold text-sky-800">+{coopBonusPoints}</p>
          <p className="text-xs text-gray-700">Co-op Bonus</p>
        </div>
      </div>

      {teammates.length > 0 && (
        <div className="space-y-2 pt-1">
          <label className="block text-xs font-medium text-emerald-950">
            Give a quick shout-out to a teammate:
            <select
              value={selectedTeammate}
              onChange={(e) => setSelectedTeammate(e.target.value)}
              className="mt-1 block min-h-11 w-full rounded-md border border-emerald-300 bg-white px-3 py-2 text-base text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700"
            >
              {teammates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            {PRESET_SHOUTOUTS.map((s) => (
              <button
                key={s.key}
                type="button"
                disabled={sending || !selectedTeammate}
                onClick={() => handleSendShoutout(s.key)}
                className="inline-flex min-h-11 items-center rounded-full border border-emerald-300 bg-white px-3.5 py-2 text-sm font-medium text-emerald-950 hover:bg-emerald-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 disabled:opacity-50"
              >
                <span aria-hidden="true" className="mr-1.5">
                  {s.emoji}
                </span>
                {s.label}
              </button>
            ))}
          </div>
          <p
            role="status"
            aria-live="polite"
            className={sentMessage ? "text-xs font-medium text-emerald-900" : "sr-only"}
          >
            {sentMessage}
          </p>
          {errorMessage && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {errorMessage}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
