"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { celebrationForResult, arrivalCelebration } from "@/lib/play/celebration";
import { hapticSuccess } from "@/lib/native/haptics";
import { errorMessage, postJsonStrict, safeFetch } from "@/lib/play/play-api";
import { useGeoTracking, type GeoTracking } from "@/lib/play/use-geo-tracking";
import { useStopHints, type StopHints } from "@/lib/play/use-stop-hints";
import { useCheckIn, type CheckIn } from "@/lib/play/use-check-in";
import { isChildAccount } from "@/lib/play/child-account";
import type { CelebrationControls } from "@/lib/play/use-celebration-state";
import type { PlaySession } from "@/lib/play/use-play-session";
import type { PrivacyNotice } from "@/lib/services/privacy-notice";
import { initialStep, stepAfterStart } from "@/lib/play/stop-state";
import { navigationAids } from "@/lib/play/navigation-help";
import { maxAttemptsFor } from "@/lib/hunts/attempt-limits";
import type { AnswerFeedback, Find, HotCold, LocationConsent, StopStep } from "@/lib/play/play-types";

export interface StopFlow extends GeoTracking, CheckIn {
  step: StopStep;
  setStep: Dispatch<SetStateAction<StopStep>>;
  answer: string;
  setAnswer: Dispatch<SetStateAction<string>>;
  feedback: AnswerFeedback | null;
  score: number | null;
  breakdown: Record<string, number> | null;
  /** Scoring version 2: how long the stop took, from the server. Null otherwise. */
  solveMs: number | null;
  canRetry: boolean;
  /** Answers used on this stop, as the server last reported (0 before the first). */
  attempt: number;
  /** Answers allowed per stop on this hunt (lib/hunts/attempt-limits). */
  maxAttempts: number;
  /** The stop ended because the last try was a miss. */
  outOfTries: boolean;
  hotCold: HotCold | null;
  error: string | null;
  setError: (message: string | null) => void;
  locationConsent: LocationConsent;
  setLocationConsent: Dispatch<SetStateAction<LocationConsent>>;
  privacyNotice: PrivacyNotice | null;
  closePrivacyNotice: () => void;
  submitting: boolean;
  finishing: boolean;
  uploadingPhoto: boolean;
  hints: StopHints;
  /** True while "I'm ready" is waiting for the server to start the stop. */
  starting: boolean;
  /** "I'm ready": starts the stop on the server, which then releases its details. */
  handleReady: () => Promise<void>;
  /** Fetches a challenge the server held back until arrival (Medium and Hard hunts). */
  loadChallenge: () => Promise<void>;
  handleReadingCheckPassed: () => void;
  handleClueRead: () => void;
  handleSubmitAnswer: () => Promise<void>;
  handleCapturePhoto: (file: File) => Promise<void>;
  handleCaptureSkip: () => void;
  handleNextFind: () => void;
  handlePreviousFind: () => void;
  handleFinishHunt: () => Promise<void>;
}

/**
 * Per-stop state machine: prime (the ready step: primer or plain gate, ending
 * in "I'm ready", which starts the stop on the server) → reading check → clue
 * → navigate → challenge → capture → feedback, plus every handler that moves
 * it along. Nothing about where the stop is exists on the device before the
 * start (issue #16).
 */
export function useStopFlow(
  huntId: string | string[] | undefined,
  session: PlaySession,
  celebration: CelebrationControls
): StopFlow {
  const { finds, currentIndex, setCurrentIndex, completedFinds, setCompletedFinds, setSessionScore, huntMeta, finishHunt } = session;
  const { delivery, setClueBoardOpen, refreshStops, applyStartedStop } = session;
  const { celebrate } = celebration;
  const currentFind = finds[currentIndex];

  const [step, setStep] = useState<StopStep>("prime");
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState<AnswerFeedback | null>(null);
  const [score, setScore] = useState<number | null>(null);
  const [breakdown, setBreakdown] = useState<Record<string, number> | null>(null);
  const [solveMs, setSolveMs] = useState<number | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // The server's limit once it has answered; until then, the hunt's mode.
  const [serverMaxAttempts, setServerMaxAttempts] = useState<number | null>(null);
  const maxAttempts = serverMaxAttempts ?? maxAttemptsFor(huntMeta as Record<string, unknown>);
  const [outOfTries, setOutOfTries] = useState(false);
  const [hotCold, setHotCold] = useState<HotCold | null>(null);
  const [error, setErrorState] = useState<string | null>(null);
  // Whether the player has agreed (via the location primer) to share their
  // location for this hunt. GPS only starts once this is "granted", so the
  // system prompt never appears without an explanation first. Kept for the
  // whole hunt so the primer isn't shown again at every stop.
  const [locationConsent, setLocationConsent] = useState<LocationConsent>("pending");
  // Just-in-time privacy notice after a completed find (storyline S6).
  const [privacyNotice, setPrivacyNotice] = useState<PrivacyNotice | null>(null);
  const closePrivacyNotice = useCallback(() => setPrivacyNotice(null), []);
  const [arrivedCelebrated, setArrivedCelebrated] = useState(false);
  const submittingRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const resetForFindRef = useRef<string | null>(null);
  const refreshedForRef = useRef<string | null>(null);
  const startingRef = useRef(false);
  const challengeLoadingRef = useRef(false);
  const challengeRequestedForRef = useRef<string | null>(null);
  const [starting, setStarting] = useState(false);

  const setError = useCallback((message: string | null) => setErrorState(message), []);
  const hints = useStopHints(huntId, currentFind, setError);
  const { resetHints } = hints;

  const onArrived = useCallback(() => {
    // The "you found it!" beat — the most satisfying moment in a hunt.
    if (!arrivedCelebrated) {
      const beat = arrivalCelebration();
      celebrate(beat.headline, undefined, beat.intensity);
      setArrivedCelebrated(true);
    }
    setStep("challenge");
  }, [arrivedCelebrated, celebrate]);

  // Hard hunts have no meter and no automatic arrival: no fixes go to the server.
  const sendFixes = navigationAids(session.navigationHelp).meter;
  const geo = useGeoTracking({ huntId, step, currentFind, locationConsent, sendFixes, onHotCold: setHotCold, onArrived });
  const { setGpsStatus, userPos } = geo;

  // ── Reset step state when changing finds ────────────
  useEffect(() => {
    if (!currentFind) return;
    // Only when the player moves to a different stop. Completing the current
    // stop also changes completedFinds, and resetting then would wipe the
    // results and skip the photo step.
    if (resetForFindRef.current === currentFind.id) return;
    resetForFindRef.current = currentFind.id;
    // Not started: the ready step. Started (a reload mid-stop): the clue.
    setStep(initialStep(currentFind, completedFinds.has(currentFind.id)));
    setAnswer("");
    setFeedback(null);
    setScore(null);
    setBreakdown(null);
    setSolveMs(null);
    setCanRetry(false);
    setAttempt(0);
    setServerMaxAttempts(null);
    setOutOfTries(false);
    setHotCold(null);
    setArrivedCelebrated(false);
    resetHints();
    setGpsStatus("waiting");
    setErrorState(null);
  }, [currentIndex, currentFind, completedFinds, resetHints, setGpsStatus]);

  // A stop the clue order hadn't opened when the list was loaded (the next
  // stop, right after finishing one) has no primer yet: fetch the list again,
  // once per stop. handleReady retries if this fails.
  useEffect(() => {
    if (!currentFind || currentFind.started_at || currentFind.open) return;
    if (refreshedForRef.current === currentFind.id) return;
    refreshedForRef.current = currentFind.id;
    refreshStops().catch((err) => setErrorState(errorMessage(err, "Couldn't load this stop. Check your connection and try again.")));
  }, [currentFind, refreshStops]);

  // "I'm ready": the server starts the stop's clock and only then sends its
  // clue, place and challenge. Safe to repeat: the start time is set once.
  const handleReady = useCallback(async () => {
    if (!currentFind || startingRef.current) return;
    const findId = currentFind.id;
    startingRef.current = true;
    setStarting(true);
    setErrorState(null);
    try {
      if (!currentFind.open) {
        // Not opened by the clue order yet (see the effect above): reload first.
        await refreshStops();
        return;
      }
      const data = await postJsonStrict<{ stop: Find }>(`/api/v1/play/${huntId}/start-stop`, { find_id: findId });
      applyStartedStop(data.stop);
      // Unless the player switched stops while the request was out.
      if (resetForFindRef.current === findId) setStep(stepAfterStart(data.stop));
    } catch (err) {
      setErrorState(errorMessage(err, "Couldn't start this stop. Please try again."));
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  }, [currentFind, huntId, refreshStops, applyStartedStop]);

  // Medium and Hard hunts keep the challenge on the server until the player
  // has arrived. start-stop returns the stop again, now with it; nothing is
  // restarted (the start time is set once).
  const loadChallenge = useCallback(async () => {
    if (!currentFind?.challenge_pending || challengeLoadingRef.current) return;
    const findId = currentFind.id;
    challengeLoadingRef.current = true;
    setErrorState(null);
    try {
      const data = await postJsonStrict<{ stop: Find }>(`/api/v1/play/${huntId}/start-stop`, { find_id: findId });
      applyStartedStop(data.stop);
    } catch (err) {
      setErrorState(errorMessage(err, "Couldn't load the challenge. Check your connection and try again."));
    } finally {
      challengeLoadingRef.current = false;
    }
  }, [currentFind, huntId, applyStartedStop]);

  // Once per arrival; "Try again" on the challenge sheet calls loadChallenge after a failure.
  useEffect(() => {
    if (step !== "challenge" || !currentFind?.challenge_pending) return;
    if (challengeRequestedForRef.current === currentFind.id) return;
    challengeRequestedForRef.current = currentFind.id;
    void loadChallenge();
  }, [step, currentFind, loadChallenge]);

  const handleReadingCheckPassed = useCallback(() => setStep("clue"), []);
  const handleClueRead = useCallback(() => setStep("navigate"), []);

  const onCheckedIn = useCallback(() => setStep("challenge"), []);
  const checkIn = useCheckIn({ huntId, currentFind, userPos, locationConsent, setError, onArrived: onCheckedIn });

  const handleSubmitAnswer = useCallback(async () => {
    if (!currentFind || !answer || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setErrorState(null);

    try {
      const data = await postJsonStrict<Record<string, unknown>>(`/api/v1/play/${huntId}/answer`, {
        find_id: currentFind.id,
        answer,
      });
      const resultFeedback = data.feedback as AnswerFeedback | null;
      const resultScore = data.score as number;
      const resultBreakdown = data.breakdown as Record<string, number> | null;

      setFeedback(resultFeedback);
      setScore(resultScore);
      setBreakdown(resultBreakdown);
      setSolveMs(typeof data.solve_ms === "number" ? data.solve_ms : null);
      setCanRetry(data.can_retry === true);
      if (typeof data.attempt === "number") setAttempt(data.attempt);
      if (typeof data.max_attempts === "number") setServerMaxAttempts(data.max_attempts);

      if (data.is_complete) {
        // A miss on the last try: the results screen says so.
        setOutOfTries(resultFeedback?.type !== "correct");
        setCompletedFinds((prev) => new Set([...prev, currentFind.id]));
        void hapticSuccess();
        // Surface the payoff immediately — points land in the celebration, not
        // buried behind the optional photo step.
        const celeb = celebrationForResult(
          {
            feedbackType: resultFeedback?.type as string,
            score: resultScore,
            attempt: data.attempt as number | undefined,
            breakdown: resultBreakdown,
          },
          !!huntMeta.hide_scores
        );
        const newBadge = Array.isArray(data.badges_earned) && data.badges_earned.length > 0;
        const pointsLine = celeb.points != null ? `+${celeb.points} points` : undefined;
        celebrate(
          celeb.headline,
          newBadge ? [pointsLine, "New badge earned!"].filter(Boolean).join(" · ") : pointsLine,
          celeb.intensity
        );
        if (typeof resultScore === "number" && !huntMeta.hide_scores) {
          setSessionScore((s) => s + resultScore);
        }
        const notice = data.privacy_notice as PrivacyNotice | undefined;
        if (notice?.id) setPrivacyNotice(notice);
        setStep("capture");
        // Finishing a stop opens the next one in the player's order: fetch it
        // (and its primer) while they look at the results. If this fails, the
        // next stop reloads itself when the player reaches it.
        refreshStops().catch(() => undefined);
      }
    } catch (err) {
      setErrorState(errorMessage(err, "Failed to submit answer"));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [currentFind, huntId, answer, huntMeta.hide_scores, celebrate, setCompletedFinds, setSessionScore, refreshStops]);

  const handleCapturePhoto = useCallback(
    async (file: File) => {
      if (!currentFind || uploadingPhoto) return;
      setUploadingPhoto(true);
      setErrorState(null);
      try {
        const formData = new FormData();
        // A child's photo never leaves the device (COPPA); the server records only that one was taken.
        if ((await isChildAccount()) !== true) formData.append("file", file);
        formData.append("find_id", currentFind.id);
        await safeFetch(`/api/v1/play/${huntId}/capture`, { method: "POST", body: formData });
        setStep("feedback");
      } catch (err) {
        setErrorState(errorMessage(err, "Failed to upload photo"));
      } finally {
        setUploadingPhoto(false);
      }
    },
    [currentFind, huntId, uploadingPhoto]
  );

  const handleCaptureSkip = useCallback(() => setStep("feedback"), []);

  const handleNextFind = useCallback(() => {
    // All clues at once: back to the list to pick the next one.
    if (delivery === "all_at_once") setClueBoardOpen(true);
    else if (currentIndex < finds.length - 1) setCurrentIndex(currentIndex + 1);
  }, [delivery, setClueBoardOpen, currentIndex, finds.length, setCurrentIndex]);

  const handlePreviousFind = useCallback(() => {
    setCurrentIndex(Math.max(0, currentIndex - 1));
  }, [currentIndex, setCurrentIndex]);

  const handleFinishHunt = useCallback(async () => {
    if (finishing) return;
    setFinishing(true);
    setErrorState(null);
    try {
      await finishHunt({
        findsCompleted: completedFinds.size,
        totalFinds: finds.length,
        hideScores: !!huntMeta.hide_scores,
      });
    } catch (err) {
      setErrorState(errorMessage(err, "Failed to complete hunt"));
    } finally {
      setFinishing(false);
    }
  }, [finishing, finishHunt, completedFinds.size, finds.length, huntMeta.hide_scores]);

  return {
    ...geo,
    ...checkIn,
    step,
    setStep,
    answer,
    setAnswer,
    feedback,
    score,
    breakdown,
    solveMs,
    canRetry,
    attempt,
    maxAttempts,
    outOfTries,
    hotCold,
    error,
    setError,
    locationConsent,
    setLocationConsent,
    privacyNotice,
    closePrivacyNotice,
    submitting,
    finishing,
    uploadingPhoto,
    hints,
    starting,
    handleReady,
    loadChallenge,
    handleReadingCheckPassed,
    handleClueRead,
    handleSubmitAnswer,
    handleCapturePhoto,
    handleCaptureSkip,
    handleNextFind,
    handlePreviousFind,
    handleFinishHunt,
  };
}
