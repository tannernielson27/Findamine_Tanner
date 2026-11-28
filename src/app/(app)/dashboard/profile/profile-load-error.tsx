"use client";

import { LoadError } from "@/components/ui/load-error";

interface RetryProps {
  onRetry: () => void;
}

/** The whole profile failed to load. */
export function ProfileLoadError({ onRetry }: RetryProps) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      <LoadError message="We couldn't load your profile. Check your connection and try again." onRetry={onRetry} />
    </main>
  );
}

/** Stands in for the stats row when the stats failed, so it never shows made-up zeros. */
export function StatsLoadError({ onRetry }: RetryProps) {
  return (
    <LoadError
      className="mt-5 rounded-[18px] border border-themed-border bg-surface p-4"
      message="We couldn't load your stats."
      onRetry={onRetry}
    />
  );
}
