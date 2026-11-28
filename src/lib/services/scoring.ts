/**
 * Findamine Scoring Engine, version 1
 *
 * Scores hunts on scoring version 1 (lib/hunts/scoring-version.ts): every hunt
 * made before version 2 (lib/services/scoring-v2.ts). Its results must not
 * change: stored version 1 scores are research data.
 *
 * Implements the spec from FEATURES/Hunts and Challenges:
 * score = correctness×W1 + masteryBonus×W2 + completion×W3 + speed×W4 - hintPenalty
 * Minimum 5 points for any attempt (never zero).
 */

import { maxAttemptsForMode, type ScoringMode } from "@/lib/hunts/attempt-limits";

export interface ScoringConfig {
  correctnessWeight: number;
  masteryBonusWeight: number;
  completionWeight: number;
  speedWeight: number;
  clueHintPenalty: number;      // -2 per clue hint (navigation)
  challengeHintPenalty: number;  // -5 per challenge hint (learning)
  maxScore: number;
  minScore: number;
}

export const DEFAULT_SCORING: ScoringConfig = {
  correctnessWeight: 0.60,
  masteryBonusWeight: 0.15,
  completionWeight: 0.15,
  speedWeight: 0.10,
  clueHintPenalty: 2,
  challengeHintPenalty: 5,
  maxScore: 100,
  minScore: 5,
};

export interface ScoringInput {
  isCorrect: boolean;
  partialCredit?: number; // 0-1 scale for partial answers
  attemptNumber: number;
  hintsUsed: number;              // legacy — total hints (backward compat)
  clueHintsUsed?: number;        // clue/navigation hints used
  challengeHintsUsed?: number;   // challenge/learning hints used
  timeSpentSeconds: number;
  expectedTimeSeconds?: number;
  isFirstAttempt: boolean;
  challengeType: string;
  scoringMode?: ScoringMode;
}

export interface ScoringResult {
  totalScore: number;
  breakdown: {
    correctness: number;
    masteryBonus: number;
    completion: number;
    speed: number;
    hintPenalty: number;
    effortCredit: number;
  };
  feedback: {
    type: "correct" | "incorrect" | "partial";
    attemptNumber: number;
    canRetry: boolean;
  };
}

export function calculateScore(
  input: ScoringInput,
  config: ScoringConfig = DEFAULT_SCORING
): ScoringResult {
  // Apply scoring mode overrides
  const effectiveConfig = { ...config };
  // Attempts per mode come from the shared table (lib/hunts/attempt-limits):
  // binary 1 (no retries), lenient 10, mastery 99 (unlimited), standard 5.
  const maxAttempts = maxAttemptsForMode(input.scoringMode);
  // Read into a local: the caller's input is never changed.
  let partialCredit = input.partialCredit;

  switch (input.scoringMode) {
    case "binary":
      // No partial credit
      partialCredit = undefined;
      break;
    case "lenient":
      // Extra growth credit, free hints
      effectiveConfig.clueHintPenalty = 0;
      effectiveConfig.challengeHintPenalty = 0;
      effectiveConfig.minScore = 10;
      break;
    // "mastery", "standard" or undefined: default weights
  }

  // Correctness (0-100)
  let correctness = 0;
  if (input.isCorrect) {
    correctness = 100;
  } else if (partialCredit !== undefined) {
    correctness = Math.round(partialCredit * 100);
  }

  // Attempt decay: reduce by 15% per retry
  const attemptMultiplier = Math.max(0.4, 1 - (input.attemptNumber - 1) * 0.15);
  correctness = Math.round(correctness * attemptMultiplier);

  // Mastery bonus: extra points for first-attempt correct
  const masteryBonus = input.isCorrect && input.isFirstAttempt ? 50 : 0;

  // Completion bonus: points just for attempting
  const completion = 20;

  // Speed bonus (only if correct, never penalize for taking time)
  let speed = 0;
  if (input.isCorrect && input.expectedTimeSeconds && input.timeSpentSeconds > 0) {
    const ratio = input.expectedTimeSeconds / input.timeSpentSeconds;
    speed = ratio >= 1.5 ? 10 : ratio >= 1.0 ? 5 : 0;
  }

  // Hint penalty (split: clue hints cost less than challenge hints)
  const clueHints = Math.max(0, Math.floor(input.clueHintsUsed ?? 0));
  const challengeHints = Math.max(0, Math.floor(input.challengeHintsUsed ?? input.hintsUsed ?? 0));
  const hintPenalty =
    clueHints * effectiveConfig.clueHintPenalty +
    challengeHints * effectiveConfig.challengeHintPenalty;

  // Effort credit (minimum points for any attempt)
  const effortCredit = input.isCorrect ? 0 : effectiveConfig.minScore;

  // Weighted total
  const rawScore =
    correctness * effectiveConfig.correctnessWeight +
    masteryBonus * effectiveConfig.masteryBonusWeight +
    completion * effectiveConfig.completionWeight +
    speed * effectiveConfig.speedWeight -
    hintPenalty +
    effortCredit;

  const totalScore = Math.max(
    effectiveConfig.minScore,
    Math.min(effectiveConfig.maxScore, Math.round(rawScore))
  );

  // Determine feedback type
  let feedbackType: "correct" | "incorrect" | "partial" = "incorrect";
  if (input.isCorrect) feedbackType = "correct";
  else if (partialCredit && partialCredit > 0) feedbackType = "partial";

  return {
    totalScore,
    breakdown: {
      correctness: Math.round(correctness * effectiveConfig.correctnessWeight),
      masteryBonus: Math.round(masteryBonus * effectiveConfig.masteryBonusWeight),
      completion: Math.round(completion * effectiveConfig.completionWeight),
      speed: Math.round(speed * effectiveConfig.speedWeight),
      hintPenalty,
      effortCredit,
    },
    feedback: {
      type: feedbackType,
      attemptNumber: input.attemptNumber,
      canRetry: !input.isCorrect && input.attemptNumber < maxAttempts,
    },
  };
}

/**
 * Growth mindset feedback messages by result type and age band. A wrong
 * answer invites another try only while the hunt's limit (maxAttempts, from
 * lib/hunts/attempt-limits) leaves one.
 */
export function getGrowthMindsetMessage(
  type: "correct" | "incorrect" | "partial",
  ageBand: string = "intermediate",
  attemptNumber: number = 1,
  maxAttempts: number = maxAttemptsForMode("standard")
): { main: string; explanation: string; nextSteps: string } {
  const triesLeft = attemptNumber < maxAttempts;
  const messages = {
    correct: {
      primary: {
        main: "You got it! Great job!",
        explanation: "Your careful thinking helped you find the answer.",
        nextSteps: "Ready for the next stop? Let's keep exploring!",
      },
      intermediate: {
        main: "Excellent work! Your effort paid off.",
        explanation: "The strategy you used to work through this shows real thinking.",
        nextSteps: "Let's see what the next challenge has in store.",
      },
      teen: {
        main: "Solid work. Your approach was effective.",
        explanation: "Your reasoning demonstrates strong problem-solving skills.",
        nextSteps: "On to the next challenge.",
      },
      adult: {
        main: "Nailed it.",
        explanation: "Good read on the clue. Your reasoning held up.",
        nextSteps: "On to the next stop.",
      },
    },
    incorrect: {
      primary: {
        main: "Not quite, but that's okay! Learning takes practice.",
        explanation: "Every try helps your brain grow stronger.",
        nextSteps: triesLeft ? "Want to try again? You can do it!" : "Let's move on and come back to this idea later.",
      },
      intermediate: {
        main: "Not the answer we were looking for, but your effort matters.",
        explanation: "Mistakes are part of learning. Think about what you noticed at this location.",
        nextSteps: triesLeft ? "Try a different approach. What else do you notice?" : "Let's continue. You'll get more chances to practice.",
      },
      teen: {
        main: "That's not it. Let's reconsider.",
        explanation: "Think about what information from the clue or location might help narrow it down.",
        nextSteps: triesLeft ? "Give it another shot with a different angle." : "Moving on. This kind of challenge builds resilience.",
      },
      adult: {
        main: "Not quite.",
        explanation: "Take another look at the primer and what's around you. The detail you need is usually there.",
        nextSteps: triesLeft ? "Give it another go." : "Let's move on. You can come back to this one.",
      },
    },
    partial: {
      primary: {
        main: "You're getting closer! Almost there!",
        explanation: "Part of your answer was really good. Keep thinking!",
        nextSteps: "Can you add a little more to your answer?",
      },
      intermediate: {
        main: "You're on the right track! Your thinking is heading in a good direction.",
        explanation: "You've identified part of the answer. Consider what else the location tells you.",
        nextSteps: "Try building on what you already have.",
      },
      teen: {
        main: "Partially correct. You've got the right idea.",
        explanation: "Your reasoning captures part of the answer. Consider what's missing.",
        nextSteps: "Refine your response with the additional context.",
      },
      adult: {
        main: "Partly there. Partial credit.",
        explanation: "You've got part of it. Something's still missing.",
        nextSteps: "Add the missing piece and resubmit.",
      },
    },
  };

  const bandMessages = messages[type];
  const band = (ageBand in bandMessages ? ageBand : "intermediate") as keyof typeof bandMessages;
  return bandMessages[band];
}
