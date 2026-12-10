export type BoardScopeType = "global" | "hunt" | "find";
export type FlagReasonCategory = "harassment" | "profanity" | "spoiler" | "unsafe_stop" | "other";
export type ModerationDecision = "approved" | "rejected" | "escalated";

export interface FlagEvaluation {
  decision: ModerationDecision;
  rationale: string;
  escalateToCreator: boolean;
  escalateToAdmin: boolean;
}

const SEVERE_PATTERNS: readonly RegExp[] = [
  /\b(kill\s+yourself|kys|hate\s+you|idiot|stupid|loser|shut\s+up|ugly|dumb)\b/i,
  /\b(fuck|shit|bitch|asshole|damn)\b/i,
];

/**
 * Evaluates a flagged board post using deterministic safety rules (and optional
 * structured reasoning) to auto-reject clear violations, approve harmless notes,
 * or escalate edge cases & unsafe-stop notices to Hunt Creator + Site Admins.
 */
export function evaluateBoardFlag(params: {
  postText: string;
  reasonCategory: FlagReasonCategory;
  reasonDetail?: string | null;
}): FlagEvaluation {
  const text = params.postText.trim();
  const detail = (params.reasonDetail ?? "").trim();

  // Safety / accessibility reports about a stop ALWAYS notify both creator and admin.
  if (params.reasonCategory === "unsafe_stop") {
    return {
      decision: "escalated",
      rationale: "Stop safety or accessibility notice raised to the Hunt Creator and Site Admins.",
      escalateToCreator: true,
      escalateToAdmin: true,
    };
  }

  // Clear profanity or derogatory language -> auto-reject & notify admin for pattern tracking.
  if (SEVERE_PATTERNS.some((re) => re.test(text))) {
    return {
      decision: "rejected",
      rationale: "Contains derogatory or profane language not allowed on community boards.",
      escalateToCreator: false,
      escalateToAdmin: true,
    };
  }

  // Spoiler or nuanced harassment/other with explanation -> edge case -> escalate.
  if (params.reasonCategory === "spoiler" || detail.length >= 10 || params.reasonCategory === "harassment") {
    return {
      decision: "escalated",
      rationale: "Edge case queued for Hunt Creator and Admin review.",
      escalateToCreator: true,
      escalateToAdmin: true,
    };
  }

  return {
    decision: "approved",
    rationale: "No policy violation detected; post remains visible.",
    escalateToCreator: false,
    escalateToAdmin: false,
  };
}

export type PlayerArchetypeKey =
  | "precision_solver"
  | "team_glue"
  | "together_explorer"
  | "divide_and_conquer"
  | "trailblazer";

export interface PlayerArchetype {
  key: PlayerArchetypeKey;
  title: string;
  badgeEmoji: string;
  highlight: string;
}

/**
 * Positive-only player/team archetype selector. Every archetype celebrates a
 * genuine strength; no player or team is ever given a negative rank or label.
 */
export function computePlayerArchetype(params: {
  accuracyPercent: number;
  pingsAndReactionsSent: number;
  teamTogetherPercent: number;
  parallelStopsCovered: number;
}): PlayerArchetype {
  if (params.pingsAndReactionsSent >= 5) {
    return {
      key: "team_glue",
      title: "Team Glue",
      badgeEmoji: "🤝",
      highlight: `Shared ${params.pingsAndReactionsSent} helpful pings & encouragements!`,
    };
  }
  if (params.accuracyPercent >= 85) {
    return {
      key: "precision_solver",
      title: "Precision Solver",
      badgeEmoji: "🎯",
      highlight: `${Math.round(params.accuracyPercent)}% accuracy across stops!`,
    };
  }
  if (params.teamTogetherPercent >= 75) {
    return {
      key: "together_explorer",
      title: "Together Explorers",
      badgeEmoji: "🧭",
      highlight: "Stayed connected with teammates throughout the hunt!",
    };
  }
  if (params.parallelStopsCovered >= 2) {
    return {
      key: "divide_and_conquer",
      title: "Divide & Conquer",
      badgeEmoji: "⚡",
      highlight: "Covered multiple clues in parallel as a team!",
    };
  }
  return {
    key: "trailblazer",
    title: "Trailblazer",
    badgeEmoji: "🌟",
    highlight: "Explored the real world and finished strong!",
  };
}

export interface HuntTeamAggregate {
  strategy: "together" | "split_up";
  usedMessaging: boolean;
  durationMinutes: number;
  accuracyPercent: number;
}

export interface HuntLesson {
  id: string;
  title: string;
  insight: string;
}

/**
 * Generates positive, encouraging, aggregate "Lessons from Today's Hunt".
 * Requires N >= 4 teams before making group-pattern comparisons; otherwise
 * returns encouraging descriptive highlights without overclaiming.
 */
export function computeHuntLessons(teams: readonly HuntTeamAggregate[]): HuntLesson[] {
  if (teams.length < 4) {
    return [
      {
        id: "early_highlights",
        title: "Today's Exploration Highlights",
        insight:
          "More group patterns unlock once at least 4 teams finish—meanwhile, check your Team Spirit and Shout-Outs below!",
      },
    ];
  }

  const lessons: HuntLesson[] = [];
  const together = teams.filter((t) => t.strategy === "together");
  const splitUp = teams.filter((t) => t.strategy === "split_up");

  if (together.length > 0 && splitUp.length > 0) {
    const avgAccTogether =
      together.reduce((s, t) => s + t.accuracyPercent, 0) / together.length;
    const avgAccSplit =
      splitUp.reduce((s, t) => s + t.accuracyPercent, 0) / splitUp.length;
    const avgTimeTogether =
      together.reduce((s, t) => s + t.durationMinutes, 0) / together.length;
    const avgTimeSplit =
      splitUp.reduce((s, t) => s + t.durationMinutes, 0) / splitUp.length;

    if (avgTimeSplit < avgTimeTogether) {
      lessons.push({
        id: "strategy_speed",
        title: "Divide & Conquer Speed",
        insight: `Teams that split up to cover ground finished about ${Math.max(1, Math.round(avgTimeTogether - avgTimeSplit))} minutes faster on average today.`,
      });
    } else if (avgAccTogether >= avgAccSplit) {
      lessons.push({
        id: "strategy_together",
        title: "Strength in Sticking Together",
        insight: `Teams that stayed together averaged ${Math.round(avgAccTogether)}% clue accuracy by putting multiple minds on each stop.`,
      });
    }
  }

  const messagingTeams = teams.filter((t) => t.usedMessaging);
  const quietTeams = teams.filter((t) => !t.usedMessaging);
  if (messagingTeams.length > 0 && quietTeams.length > 0) {
    const msgAcc =
      messagingTeams.reduce((s, t) => s + t.accuracyPercent, 0) / messagingTeams.length;
    const quietAcc =
      quietTeams.reduce((s, t) => s + t.accuracyPercent, 0) / quietTeams.length;
    if (msgAcc >= quietAcc) {
      lessons.push({
        id: "messaging_synergy",
        title: "Communication Helps Teams Shine",
        insight: `Teams using Quick-Pings and team chat averaged ${Math.round(msgAcc)}% clue accuracy today!`,
      });
    }
  }

  if (lessons.length === 0) {
    lessons.push({
      id: "cooperative_spirit",
      title: "Cooperative Exploration",
      insight: "Both together-style and split-up teams found ways to succeed across today's stops!",
    });
  }

  return lessons;
}
