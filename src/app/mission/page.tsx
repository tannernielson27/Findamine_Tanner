import type { Metadata } from "next";
import LegalPage, { LegalSection } from "@/components/legal/legal-page";
import { OPERATOR_NAME } from "@/lib/constants/legal";

export const metadata: Metadata = {
  title: "Mission, Values & Research Provenance",
  description:
    "Why Findamine exists: our mission, vision, core values, anti-social-media design commitments, and the academic research behind every feature.",
  alternates: { canonical: "https://findamine.app/mission" },
};

const SECTIONS = [
  { id: "mission", title: "Mission & Vision" },
  { id: "values", title: "Core Values" },
  { id: "provenance", title: "Feature-to-Research Provenance" },
] as const;

interface ProvenanceRow {
  feature: string;
  research: string;
  outcome: string;
}

const PROVENANCE_ROWS: readonly ProvenanceRow[] = [
  {
    feature: "GPS Real-World Hunts & Hot/Cold Navigation",
    research: "Embodied cognition, place-based education, and outdoor youth activity research",
    outcome: "Increases outdoor movement, spatial reasoning, and shared physical presence instead of sedentary screen time.",
  },
  {
    feature: "On-Device Photo Storage & Redacted Minor Leaderboards",
    research: "COPPA, Kids Web Services (KWS) age-assurance standards, and child data-minimization",
    outcome: "Protects minor privacy and removes photo-sharing social comparison and image anxiety.",
  },
  {
    feature: "No Unsolicited Adult-to-Child Messaging",
    research: "Youth online-safety frameworks and child-protection-by-design",
    outcome: "Prevents stranger contact while letting kids participate safely in family, school, and club hunts.",
  },
  {
    feature: "Opt-In Competitive Leagues",
    research: "Self-Determination Theory (SDT: autonomy) and social-comparison psychology",
    outcome: "Prevents involuntary status anxiety; players choose if and when they want competitive rankings.",
  },
  {
    feature: "Team Roles & Interdependent Play",
    research: "Cooperative learning theory (Johnson & Johnson: positive interdependence) and team-gaming research",
    outcome: "Teaches division of labor, perspective-taking, and reliance on teammates rather than solo carry behavior.",
  },
  {
    feature: "Clubs & Human-Moderated Galleries",
    research: "Community-of-practice theory and human-in-the-loop moderation",
    outcome: "Builds safe, interest-based local communities without unmoderated public feeds or algorithmic amplification.",
  },
  {
    feature: "Choose-Your-Path / Branching Hunts",
    research: "SDT autonomy support and differentiated instruction",
    outcome: "Increases intrinsic motivation and reduces boredom or frustration across different skill levels.",
  },
  {
    feature: "Organizer Learning Rules & Standards Alignment",
    research: "Constructivist pedagogy and formative assessment best practices",
    outcome: "Connects playful outdoor exploration directly to measurable classroom and curriculum goals.",
  },
  {
    feature: "Creator Clue Reputation & Quality Signals",
    research: "Peer-review quality feedback and prosocial creator incentives",
    outcome: "Rewards thoughtful, accurate, age-appropriate clue design rather than clickbait or volume.",
  },
  {
    feature: "Scaffolded AI Hints & Anti-Offloading Guardrails",
    research: "Cognitive offloading research (Risko & Gilbert), desirable difficulties (Bjork), and Vygotsky's Zone of Proximal Development",
    outcome: "Builds lifelong learning habits: AI nudges observation and reasoning instead of handing over answers.",
  },
  {
    feature: "Quick-Pings, Preset Reactions & Team Play Pact",
    research: "Scaffolded communication (AAC) and restorative practices on co-created norms",
    outcome: "Includes under-13 explorers safely without free-text risk and fosters shared team accountability.",
  },
  {
    feature: "Pre-Send Teammate Coach & Post-Send Oops/Repair",
    research: "Pre-posting reflective nudges, psychological reactance theory, and restorative conflict repair",
    outcome: "Interrupts impulsive meanness without shaming and normalizes owning and repairing mistakes.",
  },
  {
    feature: "Co-op Multipliers, Shared Milestones & Post-Hunt Shout-Outs",
    research: "Cooperative-competition gaming research and prosocial gratitude reflection",
    outcome: "Makes teamwork score better and feel better than lone-wolf play, cementing positive peer memories.",
  },
];

/** Public Mission, Vision, Values & Research Provenance page. No sign-in needed. */
export default function MissionPage() {
  return (
    <LegalPage
      title="Mission, Values & Research Provenance"
      sections={SECTIONS}
      intro={
        <p>
          {OPERATOR_NAME} is designed to be the antithesis of extractive social media: rather than
          encouraging screen use at the expense of mental health, we design every feature around
          well-being, real-world connection, education, and cooperative joy.
        </p>
      }
    >
      <LegalSection id="mission" title="1. Mission & Vision">
        <p>
          <strong>Mission:</strong> To turn screen time into real-world curiosity, healthy teamwork,
          and lifelong learning—using AI to sharpen human thinking rather than replace it, and never
          trading a player&apos;s mental health for engagement.
        </p>
        <p>
          <strong>Vision:</strong> A world where digital games pull people outdoors and together,
          teaching young people how to explore safely, collaborate kindly, own their mistakes, and
          partner with AI as a thinking tool—proving that technology can strengthen mental well-being
          and lifelong curiosity rather than exploit attention or atrophy human judgment.
        </p>
      </LegalSection>

      <LegalSection id="values" title="2. Core Values">
        <ul>
          <li>
            <strong>Real World Over Endless Feeds:</strong> No infinite scroll, no algorithmic
            outrage, and no autoplay rabbit holes. The phone is a compass and field notebook; the
            real world is the screen.
          </li>
          <li>
            <strong>Mental Health &amp; Self-Worth Over Vanity Metrics:</strong> No follower counts,
            public popularity contests, or shame-inducing streaks. Progress celebrates curiosity,
            persistence, and helping others.
          </li>
          <li>
            <strong>Cooperation First, Healthy Competition Second:</strong> Competition is healthy
            when it is also cooperative. Individual play is always welcome, but Findamine is built so
            working together, sharing discoveries, and lifting teammates up is the most rewarding
            way to play.
          </li>
          <li>
            <strong>Accountability Without Shame:</strong> Everyone makes mistakes—especially in
            fast-moving group chats. We replace public callouts and silent bans with private, friendly
            coaching and easy ways to repair harm and move forward.
          </li>
          <li>
            <strong>Safety &amp; Privacy by Architecture, Not Fine Print:</strong> Under-13 players
            never face unsolicited adult contact or unmoderated free-text chat, and personal photos
            stay on the user&apos;s device by default.
          </li>
          <li>
            <strong>Evidence-Grounded Design:</strong> Every major feature exists for a documented
            educational, psychological, or developmental reason—not to maximize time-on-device.
          </li>
          <li>
            <strong>AI as a Coach &amp; Thinking Partner, Never a Crutch:</strong> We design against
            cognitive offloading. AI in {OPERATOR_NAME} asks guiding questions, offers Socratic
            hints, and models kind communication—never solving clues for the player or replacing
            human judgment and effort.
          </li>
        </ul>
      </LegalSection>

      <LegalSection id="provenance" title="3. Feature-to-Research Provenance">
        <p>
          Every major feature in {OPERATOR_NAME} is grounded in peer-reviewed educational,
          developmental, or human-computer interaction research and professional youth-safety
          standards:
        </p>
        <div className="mt-4 space-y-3">
          {PROVENANCE_ROWS.map((row) => (
            <div
              key={row.feature}
              className="rounded-xl border border-gray-200 bg-gray-50/70 p-4 text-sm"
            >
              <p className="font-semibold text-gray-900">{row.feature}</p>
              <p className="mt-1 text-gray-700">
                <span className="font-medium text-gray-800">Research &amp; Practice:</span>{" "}
                {row.research}
              </p>
              <p className="mt-1 text-gray-700">
                <span className="font-medium text-gray-800">Intended Positive Outcome:</span>{" "}
                {row.outcome}
              </p>
            </div>
          ))}
        </div>
      </LegalSection>
    </LegalPage>
  );
}
