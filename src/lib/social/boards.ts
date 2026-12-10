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

/**
 * Runs deterministic rules first, then (for borderline edge cases when
 * OPENAI_API_KEY is configured) asks an LLM at temperature=0 to classify
 * whether the flagged post should be approved, rejected, or escalated to
 * the Hunt Creator and Site Admins. Fails closed to "escalated" on any uncertainty.
 */
export async function evaluateBoardFlagWithLLM(params: {
  postText: string;
  reasonCategory: FlagReasonCategory;
  reasonDetail?: string | null;
}): Promise<FlagEvaluation> {
  const baseline = evaluateBoardFlag(params);
  if (baseline.decision !== "escalated" || params.reasonCategory === "unsafe_stop") {
    return baseline;
  }

  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) {
    return baseline;
  }

  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(4000),
      body: JSON.stringify({
        model: "gpt-4o-mini",
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You moderate a family-friendly outdoor scavenger hunt board. Given a flagged post and reason, return JSON {\"decision\":\"approved\"|\"rejected\"|\"escalated\",\"rationale\":\"short reason\"}. Use escalated for ambiguous edge cases.",
          },
          {
            role: "user",
            content: JSON.stringify({
              postText: params.postText.slice(0, 400),
              reasonCategory: params.reasonCategory,
              reasonDetail: (params.reasonDetail ?? "").slice(0, 300),
            }),
          },
        ],
      }),
    });

    if (!res.ok) return baseline;
    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const raw = payload.choices?.[0]?.message?.content;
    if (!raw) return baseline;
    const parsed = JSON.parse(raw) as { decision?: unknown; rationale?: unknown };
    if (
      parsed.decision === "approved" ||
      parsed.decision === "rejected" ||
      parsed.decision === "escalated"
    ) {
      return {
        decision: parsed.decision,
        rationale:
          typeof parsed.rationale === "string" && parsed.rationale.trim()
            ? parsed.rationale.trim().slice(0, 240)
            : baseline.rationale,
        escalateToCreator: parsed.decision === "escalated",
        escalateToAdmin: parsed.decision !== "approved",
      };
    }
  } catch {
    // Fall back to deterministic escalation on timeout/parse failure
  }

  return baseline;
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
