"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoadError } from "@/components/ui/load-error";
import { cn } from "@/lib/utils/cn";

interface ExploreLoadErrorProps {
  className?: string;
}

/**
 * Explore's "couldn't load hunts" alert with a Try again button.
 *
 * Retrying re-renders the page on the server (router.refresh), which runs the
 * catalogue query again: a failed query is never stored in the catalogue
 * cache (explore-catalogue.ts), so this is a real refetch, not the cached
 * failure coming back.
 */
export function ExploreLoadError({ className }: ExploreLoadErrorProps) {
  const router = useRouter();
  const [retrying, startRetry] = useTransition();

  return (
    <LoadError
      className={cn("rounded-xl border border-error/30 bg-error/10 px-4 py-3", className)}
      message="We couldn't load hunts right now."
      retrying={retrying}
      onRetry={() => startRetry(() => router.refresh())}
    />
  );
}
