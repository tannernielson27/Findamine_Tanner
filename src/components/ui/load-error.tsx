"use client";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";

export interface LoadErrorProps {
  /** What failed to load, in the player's words ("We couldn't load ..."). */
  message: string;
  onRetry: () => void;
  /** A retry is running: the button is disabled and says so. */
  retrying?: boolean;
  className?: string;
}

/**
 * A failed load with a way out: the message (announced as an alert) and a
 * "Try again" button. Used wherever a failed load would otherwise look like
 * an empty or zeroed screen.
 */
export function LoadError({ message, onRetry, retrying = false, className }: LoadErrorProps) {
  return (
    <div role="alert" className={cn("flex flex-col items-start gap-2", className)}>
      <p className="text-base text-themed-text">{message}</p>
      <Button variant="secondary" onClick={onRetry} disabled={retrying}>
        {retrying ? "Trying again…" : "Try again"}
      </Button>
    </div>
  );
}
