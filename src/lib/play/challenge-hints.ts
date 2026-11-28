import type { Find } from "@/lib/play/play-types";

/**
 * Challenge-hint levels on the play screen (levels 1-4).
 *
 * The server keeps the level the player has paid for in
 * find_completions.hints_used, never lowered, and sends it with each started
 * stop. The screen continues from there after a reload, and asks the hint
 * route for that level again to show its text: re-reading a hint the player
 * already has is free.
 */

export const MAX_HINT_LEVEL = 4;

/** A challenge hint this screen has shown for a stop. */
export interface RevealedHint {
  level: number;
  text: string;
}

/** The highest level revealed for the stop: the server's count or what this screen has shown since, whichever is higher. */
export function revealedHintLevel(find: Find | undefined, seen: RevealedHint | undefined): number {
  if (!find) return 0;
  return Math.max(find.hints_used ?? 0, seen?.level ?? 0);
}

/** The level the next "Get more help" asks for. */
export function nextHintLevel(revealed: number): number {
  return Math.min(MAX_HINT_LEVEL, revealed + 1);
}

/**
 * The level whose text should be fetched again (a reload after a hint was
 * paid for), or null when there is nothing to restore: no hint revealed yet,
 * its text already on screen, or the challenge not released to the player.
 */
export function hintLevelToRestore(find: Find | undefined, seen: RevealedHint | undefined): number | null {
  if (!find || !find.started_at || !find.tasks) return null;
  const level = revealedHintLevel(find, seen);
  if (level === 0 || (seen && seen.level >= level)) return null;
  return level;
}
