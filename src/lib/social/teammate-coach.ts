export type CoachCategory = "impatience" | "blame" | "bossy" | "dismissive";

export interface CoachEvaluation {
  status: "ok" | "coach";
  category?: CoachCategory;
  prompt?: string;
  alternatives?: string[];
}

export interface ResetChipSpec {
  key: string;
  label: string;
}

export const RESET_CHIPS: readonly ResetChipSpec[] = [
  {
    key: "too_strong",
    label: "🤝 My bad—came across too strong. Let's keep going!",
  },
  {
    key: "team_up",
    label: "✨ Sorry about that—let's team up on this clue!",
  },
  {
    key: "check_map",
    label: "🧭 Resetting—let's check the map together.",
  },
] as const;

export const RESET_CHIP_MAP = new Map<string, ResetChipSpec>(
  RESET_CHIPS.map((c) => [c.key, c])
);

interface CoachRule {
  category: CoachCategory;
  patterns: readonly RegExp[];
  prompt: string;
  alternatives: readonly string[];
}

const COACH_RULES: readonly CoachRule[] = [
  {
    category: "impatience",
    patterns: [
      /\bhurry\s*up\b/i,
      /\btaking\s+forever\b/i,
      /\bso\s+slow\b/i,
      /\bwhat('?s| is)\s+taking\s+(you|so\s+long)\b/i,
      /\bmove\s+it\b/i,
    ],
    prompt: "Heads up—this might sound rushed or frustrated. Want to try a friendlier nudge?",
    alternatives: [
      "Hey, I'm ready at the next spot—how close are you?",
      "Want a hint on that clue so we can keep moving together?",
      "No rush, just checking where everyone is!",
    ],
  },
  {
    category: "blame",
    patterns: [
      /\byour\s+fault\b/i,
      /\byou\s+(messed|screwed)\s+(it\s+)?up\b/i,
      /\bwhy\s+did\s+you\s+do\s+that\b/i,
      /\byou\s+(ruined|lost)\s+(it|this)\b/i,
    ],
    prompt: "That could feel like blame to a teammate. Want to focus on the next step instead?",
    alternatives: [
      "No worries—let's double-check the clue and try again!",
      "Easy mix-up! Let's check the map together.",
      "Good try—what should we test next?",
    ],
  },
  {
    category: "bossy",
    patterns: [
      /\bdo\s+what\s+i\s+say\b/i,
      /\bjust\s+listen\s+to\s+me\b/i,
      /\bstop\s+talking\b/i,
      /\bshut\s+up\b/i,
    ],
    prompt: "This might land a little bossy. Want to invite your team in instead?",
    alternatives: [
      "I have an idea for this clue—want to try it together?",
      "Hold up a sec, I think I spotted something on the map!",
      "Let's hear everyone's guess before we lock it in.",
    ],
  },
  {
    category: "dismissive",
    patterns: [
      /\b(that('?s| is)|that\s+idea\s+is)\s+(dumb|stupid|useless|lame)\b/i,
      /\byou('?re| are)\s+(useless|annoying|bad\s+at\s+this)\b/i,
      /\bwhatever\b/i,
    ],
    prompt: "That might sting a teammate. Want to share your thought in a kinder way?",
    alternatives: [
      "I'm not sure that one fits—what about checking another spot?",
      "Interesting idea! Could we compare it with the clue wording?",
      "Let's take a quick breather and look at the clue again.",
    ],
  },
];

/**
 * Evaluates borderline tone in team chat before sending.
 * Severe slurs/threats are handled separately by `assertCleanText`.
 */
export function evaluateMessageTone(rawMessage: string): CoachEvaluation {
  const message = rawMessage.trim();
  if (!message) return { status: "ok" };

  for (const rule of COACH_RULES) {
    if (rule.patterns.some((re) => re.test(message))) {
      return {
        status: "coach",
        category: rule.category,
        prompt: rule.prompt,
        alternatives: [...rule.alternatives],
      };
    }
  }

  return { status: "ok" };
}
