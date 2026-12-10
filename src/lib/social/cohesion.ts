export type ShoutoutKey =
  | "great_spotter"
  | "super_patient"
  | "clutch_hint"
  | "team_glue"
  | "kind_leader";

export interface ShoutoutSpec {
  key: ShoutoutKey;
  emoji: string;
  label: string;
}

export const PRESET_SHOUTOUTS: readonly ShoutoutSpec[] = [
  { key: "great_spotter", emoji: "🔭", label: "Great spotter!" },
  { key: "super_patient", emoji: "🌟", label: "Super patient!" },
  { key: "clutch_hint", emoji: "💡", label: "Clutch hint!" },
  { key: "team_glue", emoji: "🤝", label: "Team glue!" },
  { key: "kind_leader", emoji: "🧭", label: "Kind leader!" },
] as const;

export const SHOUTOUT_KEYS = new Set<ShoutoutKey>(PRESET_SHOUTOUTS.map((s) => s.key));

export function isAllowedShoutout(key: unknown): key is ShoutoutKey {
  return typeof key === "string" && SHOUTOUT_KEYS.has(key as ShoutoutKey);
}

/** Anti-spam caps for Team Spirit points within a single hunt. */
export const TEAM_SPIRIT_CAPS = {
  maxCluePingBonusPerHunt: 10,
  pointsPerUniqueCluePing: 2,
  maxReactionPointsPerHunt: 5,
  pointsPerReaction: 1,
  shoutoutPoints: 3,
  cleanPlayStreakBonus: 5,
} as const;

export interface TeamSpiritInput {
  uniqueCluesPinged: number;
  helpfulReactionsCount: number;
  shoutoutsGivenOrReceived: number;
  acceptedPact: boolean;
  /** True if player has zero unresolved reports and repaired any coach prompt. */
  cleanPlayIntact: boolean;
}

/**
 * Pure calculator for Team Spirit points, enforcing anti-spam caps and
 * rewarding repair/clean play without ever rewarding being mean first.
 */
export function computeTeamSpiritPoints(input: TeamSpiritInput): number {
  const pingPts = Math.min(
    Math.max(0, input.uniqueCluesPinged) * TEAM_SPIRIT_CAPS.pointsPerUniqueCluePing,
    TEAM_SPIRIT_CAPS.maxCluePingBonusPerHunt
  );
  const reactionPts = Math.min(
    Math.max(0, input.helpfulReactionsCount) * TEAM_SPIRIT_CAPS.pointsPerReaction,
    TEAM_SPIRIT_CAPS.maxReactionPointsPerHunt
  );
  const shoutoutPts = Math.min(Math.max(0, input.shoutoutsGivenOrReceived), 3) * TEAM_SPIRIT_CAPS.shoutoutPoints;
  const pactPts = input.acceptedPact ? 2 : 0;
  const cleanPts = input.cleanPlayIntact ? TEAM_SPIRIT_CAPS.cleanPlayStreakBonus : 0;
  return pingPts + reactionPts + shoutoutPts + pactPts + cleanPts;
}

/**
 * Cooperative Finish & Relay Bonus:
 * Rewards teams when active members contribute across stops and finish together,
 * making cooperative play strictly more rewarding than lone-wolf soloing.
 */
export function computeCoopFinishBonus(params: {
  activeMemberCount: number;
  contributingMemberCount: number;
  allMembersFinished: boolean;
}): number {
  if (params.activeMemberCount < 2) return 0;
  const participationRatio = Math.min(
    1,
    Math.max(0, params.contributingMemberCount) / params.activeMemberCount
  );
  const relayBonus = Math.round(participationRatio * 25);
  const noOneLeftBehindBonus = params.allMembersFinished ? 25 : 0;
  return relayBonus + noOneLeftBehindBonus;
}

export interface MilestoneProgress {
  totalPoints: number;
  goalPoints: number;
  percent: number;
  unlocked: boolean;
}

/**
 * Cooperative competition: calculates shared Club/Class community milestone
 * progress across all participating teams.
 */
export function computeSharedMilestoneProgress(
  teamScores: readonly number[],
  goalPoints: number
): MilestoneProgress {
  const totalPoints = teamScores.reduce((sum, s) => sum + Math.max(0, s), 0);
  const safeGoal = Math.max(1, goalPoints);
  const percent = Math.min(100, Math.round((totalPoints / safeGoal) * 100));
  return {
    totalPoints,
    goalPoints: safeGoal,
    percent,
    unlocked: totalPoints >= safeGoal,
  };
}
