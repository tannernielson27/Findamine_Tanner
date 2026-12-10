"use client";

import { useEffect, useState } from "react";
import { Camera, Lightbulb, Quote, ShieldCheck, Sparkles } from "lucide-react";
import type { HuntLesson, PlayerArchetype } from "@/lib/social/boards";
import CommunityBoard from "@/components/social/community-board";
import TeamDebriefCard, { type DebriefTeammate } from "@/components/social/team-debrief-card";

interface WrapupResponse {
  can_share_photos: boolean;
  preferences: {
    share_photos_in_mosaic: boolean;
    share_results_anonymously: boolean;
  };
  archetype: PlayerArchetype;
  lessons: HuntLesson[];
  mosaic_photos?: Array<{ id: string; find_id: string; storage_ref: string }>;
  famous_quotes: Array<{ id: string; message: string; created_at: string }>;
}

interface HuntWrapupViewProps {
  huntId: string;
  teamId?: string;
  teammates?: readonly DebriefTeammate[];
}

export default function HuntWrapupView({
  huntId,
  teamId,
  teammates = [],
}: HuntWrapupViewProps) {
  const [data, setData] = useState<WrapupResponse | null>(null);
  const [savingPref, setSavingPref] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    async function load() {
      const res = await fetch(`/api/v1/hunts/${huntId}/wrapup`);
      if (res.ok) {
        setData(await res.json());
      }
    }
    load();
  }, [huntId]);

  const updatePreference = async (patch: {
    share_photos_in_mosaic?: boolean;
    share_results_anonymously?: boolean;
  }) => {
    if (!data || savingPref) return;
    setSavingPref(true);
    setStatusMsg("");
    setErrorMsg("");
    try {
      const res = await fetch(`/api/v1/hunts/${huntId}/wrapup`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          share_photos_in_mosaic:
            patch.share_photos_in_mosaic ?? data.preferences.share_photos_in_mosaic,
          share_results_anonymously:
            patch.share_results_anonymously ?? data.preferences.share_results_anonymously,
        }),
      });
      if (res.ok) {
        const updated = await res.json();
        setData((prev) => (prev ? { ...prev, preferences: updated.preferences } : prev));
        setStatusMsg("Wrap-up privacy setting updated.");
      } else {
        setErrorMsg("Couldn't save your preference.");
      }
    } catch {
      setErrorMsg("Couldn't save your preference.");
    } finally {
      setSavingPref(false);
    }
  };

  if (!data) {
    return <p className="text-sm text-gray-700">Loading Hunt Wrap-Up...</p>;
  }

  return (
    <div className="space-y-5">
      {/* 1. Play-Style Archetype (positive-only) */}
      <section className="rounded-xl border border-sky-200 bg-sky-50 p-4">
        <div className="flex items-center gap-2">
          <Sparkles className="h-5 w-5 text-sky-800" aria-hidden="true" />
          <h2 className="text-base font-semibold text-sky-950">
            Your Play Style: {data.archetype.title}
          </h2>
        </div>
        <p className="mt-1 text-sm text-sky-900">
          <span aria-hidden="true" className="mr-1.5">
            {data.archetype.badgeEmoji}
          </span>
          {data.archetype.highlight}
        </p>
      </section>

      {/* 2. Lessons from Today's Hunt */}
      <section className="rounded-xl border border-gray-200 bg-white p-4 space-y-2">
        <div className="flex items-center gap-2">
          <Lightbulb className="h-5 w-5 text-amber-700" aria-hidden="true" />
          <h2 className="text-base font-semibold text-gray-900">Lessons from Today&apos;s Hunt</h2>
        </div>
        <ul className="space-y-2">
          {data.lessons.map((lesson) => (
            <li key={lesson.id} className="rounded-lg bg-gray-50 p-3 text-sm text-gray-800">
              <p className="font-semibold text-gray-900">{lesson.title}</p>
              <p className="mt-0.5">{lesson.insight}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* 3. Explicit Opt-In Photo Mosaic & Privacy Controls */}
      <section className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <h2 className="text-base font-semibold text-gray-900">
              Shared Hunt Mosaic &amp; Privacy
            </h2>
          </div>
          {data.mosaic_photos && data.mosaic_photos.length > 0 && (
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
              {data.mosaic_photos.length} shared photos
            </span>
          )}
        </div>

        {data.can_share_photos ? (
          <label className="flex min-h-11 items-start gap-3 text-sm text-gray-900">
            <input
              type="checkbox"
              disabled={savingPref}
              checked={data.preferences.share_photos_in_mosaic}
              onChange={(e) =>
                updatePreference({ share_photos_in_mosaic: e.target.checked })
              }
              className="mt-1 h-5 w-5 rounded border-gray-300"
            />
            <span>
              <strong>Include my hunt photos in the shared mosaic</strong> (you can turn this off
              and hide your photos anytime—your anonymous summary still helps power hunt lessons).
            </span>
          </label>
        ) : (
          <p className="flex items-center gap-2 text-sm text-gray-700">
            <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            Under-13 explorer photos stay private on your device. Your badges and mascot celebrate
            with the team instead!
          </p>
        )}

        <label className="flex min-h-11 items-start gap-3 text-sm text-gray-900">
          <input
            type="checkbox"
            disabled={savingPref}
            checked={data.preferences.share_results_anonymously}
            onChange={(e) =>
              updatePreference({ share_results_anonymously: e.target.checked })
            }
            className="mt-1 h-5 w-5 rounded border-gray-300"
          />
          <span>
            <strong>Share my results anonymously</strong> in hunt-wide lessons &amp; group patterns.
          </span>
        </label>

        <p role="status" aria-live="polite" className={statusMsg ? "text-xs text-gray-800" : "sr-only"}>
          {statusMsg}
        </p>
        {errorMsg && (
          <p role="alert" className="text-xs font-medium text-red-700">
            {errorMsg}
          </p>
        )}
      </section>

      {/* 4. Famous Quotes from the Hunt */}
      {data.famous_quotes.length > 0 && (
        <section className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2">
          <div className="flex items-center gap-2">
            <Quote className="h-4 w-4 text-amber-800" aria-hidden="true" />
            <h2 className="text-base font-semibold text-amber-950">Famous Quotes</h2>
          </div>
          <ul className="space-y-2">
            {data.famous_quotes.map((q) => (
              <li key={q.id} className="rounded-lg bg-white p-3 text-sm text-gray-900">
                &ldquo;{q.message}&rdquo;
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* 5. Team Shout-Outs (when playing on a team) */}
      {teamId && (
        <TeamDebriefCard
          teamId={teamId}
          teammates={teammates}
          cluesSolvedTogether={0}
          teamSpiritPoints={0}
          coopBonusPoints={0}
        />
      )}

      {/* 6. Revisitable Hunt Message Board */}
      <CommunityBoard scopeType="hunt" huntId={huntId} title="Hunt Memory Board" />
    </div>
  );
}
