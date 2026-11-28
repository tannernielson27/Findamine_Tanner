"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { HttpError, errorMessage, postJson, postJsonStrict } from "@/lib/play/play-api";
import { hintLevelToRestore, nextHintLevel, revealedHintLevel, type RevealedHint } from "@/lib/play/challenge-hints";
import type { Find } from "@/lib/play/play-types";

export interface StopHints {
  /** Clue hints (clue + navigate steps; cost points). */
  clueHintText: string;
  clueHintLevel: number;
  clueHintTotal: number;
  clueHintsUnavailable: boolean;
  /** True while another clue hint can be requested. */
  canRequestClueHint: boolean;
  requestClueHint: () => Promise<void>;
  /**
   * Challenge hints (challenge step; levels 1-4, each can be rated). The level
   * continues from the server's count after a reload (lib/play/challenge-hints).
   */
  hintText: string;
  hintLevel: number;
  hintRated: boolean;
  requestHint: () => Promise<void>;
  rateHint: (rating: 1 | -1) => Promise<void>;
  /**
   * Clears per-stop UI state when the player moves to another stop. Challenge
   * hints already revealed are kept per stop, and restored after a reload.
   */
  resetHints: () => void;
}

/** Clue-hint and challenge-hint state for the current stop. */
export function useStopHints(
  huntId: string | string[] | undefined,
  currentFind: Find | undefined,
  setError: (message: string | null) => void
): StopHints {
  // Challenge hints shown per stop. Kept across stop changes: going back to a
  // stop shows its hint again. After a reload the level comes from the
  // server (Find.hints_used) and the text is fetched again, free.
  const [revealed, setRevealed] = useState<Readonly<Record<string, RevealedHint>>>({});
  const restoringRef = useRef(new Set<string>());
  const [hintRated, setHintRated] = useState(false);
  const [clueHintText, setClueHintText] = useState("");
  const [clueHintLevel, setClueHintLevel] = useState(0);
  const [clueHintTotal, setClueHintTotal] = useState(0);
  const [clueHintsUnavailable, setClueHintsUnavailable] = useState(false);

  const seen = currentFind ? revealed[currentFind.id] : undefined;
  const hintLevel = revealedHintLevel(currentFind, seen);
  const hintText = seen && seen.level >= hintLevel ? seen.text : "";

  const remember = useCallback((findId: string, level: number, text: string) => {
    setRevealed((prev) => {
      const before = prev[findId];
      if (before && before.level > level) return prev;
      return { ...prev, [findId]: { level, text } };
    });
  }, []);

  // A hint paid for before a reload: show it again (the route charges only new levels).
  const restoreLevel = hintLevelToRestore(currentFind, seen);
  const restoreFindId = currentFind?.id;
  useEffect(() => {
    if (restoreLevel === null || !restoreFindId) return;
    const key = `${restoreFindId}:${restoreLevel}`;
    if (restoringRef.current.has(key)) return;
    restoringRef.current.add(key);
    postJsonStrict<{ hint: string }>(`/api/v1/play/${huntId}/hint`, { find_id: restoreFindId, level: restoreLevel })
      .then((data) => remember(restoreFindId, restoreLevel, data.hint))
      .catch((err) => setError(errorMessage(err, "Couldn't load your earlier hint")));
  }, [restoreLevel, restoreFindId, huntId, remember, setError]);

  const resetHints = useCallback(() => {
    setHintRated(false);
    setClueHintText("");
    setClueHintLevel(0);
    setClueHintTotal(0);
    setClueHintsUnavailable(false);
  }, []);

  const requestClueHint = useCallback(async () => {
    if (!currentFind) return;
    const nextLevel = clueHintLevel + 1;
    try {
      const data = await postJsonStrict<{ hint: string; level: number; total_hints: number }>(
        `/api/v1/play/${huntId}/clue-hint`,
        { find_id: currentFind.id, level: nextLevel }
      );
      setClueHintText(data.hint);
      setClueHintLevel(data.level);
      setClueHintTotal(data.total_hints);
    } catch (err) {
      if (err instanceof HttpError && err.status === 404) {
        // This stop has no clue hints: say so and take the button away
        setClueHintsUnavailable(true);
      } else {
        setError(errorMessage(err, "Failed to get a clue hint"));
      }
    }
  }, [currentFind, huntId, clueHintLevel, setError]);

  const requestHint = useCallback(async () => {
    if (!currentFind) return;
    const findId = currentFind.id;
    const nextLevel = nextHintLevel(hintLevel);
    try {
      const data = await postJsonStrict<{ hint: string }>(`/api/v1/play/${huntId}/hint`, {
        find_id: findId,
        level: nextLevel,
      });
      remember(findId, nextLevel, data.hint);
      setHintRated(false); // each new hint can be rated
    } catch (err) {
      setError(errorMessage(err, "Failed to get hint"));
    }
  }, [currentFind, huntId, hintLevel, remember, setError]);

  const rateHint = useCallback(
    async (rating: 1 | -1) => {
      const ok = await postJson("/api/v1/hints/rate", { find_id: currentFind?.id, rating });
      if (ok) setHintRated(true);
      else setError("We couldn't save your hint feedback. Please try again.");
    },
    [currentFind, setError]
  );

  const canRequestClueHint =
    !clueHintsUnavailable && (clueHintLevel < clueHintTotal || (clueHintLevel === 0 && !clueHintText));

  return {
    clueHintText,
    clueHintLevel,
    clueHintTotal,
    clueHintsUnavailable,
    canRequestClueHint,
    requestClueHint,
    hintText,
    hintLevel,
    hintRated,
    requestHint,
    rateHint,
    resetHints,
  };
}
