/**
 * How many answers a player gets at one stop, by the hunt's scoring mode
 * (hunts.metadata.scoring_mode). One table for both scoring versions, the
 * answer route and the play screen, so they never disagree.
 *
 * Pure: no I/O, safe on the server and in the browser.
 */

export type ScoringMode = "standard" | "binary" | "lenient" | "mastery";

/** Attempts allowed per scoring mode. */
export const MAX_ATTEMPTS = { standard: 5, binary: 1, lenient: 10, mastery: 99 } as const satisfies Record<
  ScoringMode,
  number
>;

/** At or above this many attempts the limit is shown as unlimited (mastery). */
const UNLIMITED_FROM = MAX_ATTEMPTS.mastery;

const MODES = Object.keys(MAX_ATTEMPTS) as ScoringMode[];

function isScoringMode(value: unknown): value is ScoringMode {
  return typeof value === "string" && (MODES as string[]).includes(value);
}

/** The hunt's scoring mode; missing or unknown is "standard". */
export function readScoringMode(meta: Readonly<Record<string, unknown>> | null | undefined): ScoringMode {
  const mode = meta?.scoring_mode;
  return isScoringMode(mode) ? mode : "standard";
}

/** Attempts allowed in a scoring mode; undefined is "standard". */
export function maxAttemptsForMode(mode: ScoringMode | undefined): number {
  return MAX_ATTEMPTS[mode ?? "standard"];
}

/** Attempts allowed at each stop of a hunt, from its metadata. */
export function maxAttemptsFor(meta: Readonly<Record<string, unknown>> | null | undefined): number {
  return maxAttemptsForMode(readScoringMode(meta));
}

/**
 * Whether this attempt (1-based) is the stop's last. Past the limit counts
 * too: if a creator lowers the limit mid-hunt, the next answer ends the stop
 * instead of leaving it stuck.
 */
export function isFinalAttempt(attemptNumber: number, maxAttempts: number): boolean {
  return attemptNumber >= maxAttempts;
}

export interface AttemptStatus {
  /** "Attempt 2 of 5" for the next answer; null before the first, or when unlimited. */
  label: string | null;
  /** "4 tries left" after a miss; null otherwise. */
  triesLeftText: string | null;
  /** Shown when the next answer is the last one. */
  warning: string | null;
}

const NONE: AttemptStatus = { label: null, triesLeftText: null, warning: null };

/**
 * What the challenge sheet says about attempts, given how many answers the
 * player has used on this stop and the hunt's limit.
 */
export function attemptStatus(attemptsUsed: number, maxAttempts: number): AttemptStatus {
  if (maxAttempts >= UNLIMITED_FROM) return NONE;
  const left = maxAttempts - attemptsUsed;
  if (left <= 0) return NONE;
  if (attemptsUsed <= 0) {
    return maxAttempts === 1 ? { ...NONE, warning: "One try on this one. Make it count!" } : NONE;
  }
  return {
    label: `Attempt ${attemptsUsed + 1} of ${maxAttempts}`,
    triesLeftText: `${left} ${left === 1 ? "try" : "tries"} left`,
    warning: left === 1 ? "Last try. Take your time." : null,
  };
}
