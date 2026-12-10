# Findamine: Mission, Vision, Values, Research Provenance & App Gap Audit

> **Status:** Draft design & content specification (held off `main` until after the active Friday event).  
> **Target Surface:** Public & in-app `/mission` (with `/provenance` anchor or route), linked from the app footer, Settings, Help/Safety, and Onboarding across Web, iOS, and Android.

---

## 1. Mission, Vision, and Values

### Mission
**To turn screen time into real-world curiosity, healthy teamwork, and lifelong learning—using AI to sharpen human thinking rather than replace it, and never trading a player's mental health for engagement.**

### Vision
A world where digital games pull people *outdoors* and *together*, teaching young people how to explore safely, collaborate kindly, own their mistakes, and partner with AI as a thinking tool—proving that technology can strengthen mental well-being and lifelong curiosity rather than exploit attention or atrophy human judgment.

### Core Values (The Antithesis of Extractive Social Media)
1. **Real World Over Endless Feeds**  
   No infinite scroll, no algorithmic outrage, no autoplay rabbit holes. The phone is a compass and field notebook; the real world is the screen.
2. **Mental Health & Self-Worth Over Vanity Metrics**  
   No follower counts, public popularity contests, or shame-inducing streaks. Progress celebrates curiosity, persistence, and helping others.
3. **Cooperation First, Healthy Competition Second**  
   Competition is only healthy when it is also cooperative. Individual play is always welcome, but Findamine is built so working together, sharing discoveries, and lifting teammates up is the most rewarding way to play.
4. **Accountability Without Shame**  
   Everyone makes mistakes—especially in fast-moving group chats. We replace public callouts and silent bans with private, friendly coaching and easy ways to repair harm and move forward.
5. **Safety & Privacy by Architecture, Not Fine Print**  
   Under-13 players never face unsolicited adult contact or unmoderated free-text chat, and personal photos stay on the user's device by default.
6. **Evidence-Grounded Design**  
   Every major feature exists for a documented educational, psychological, or developmental reason—not to maximize "time-on-device."
7. **AI as a Coach & Thinking Partner, Never a Crutch**  
   We design against *cognitive offloading*. AI in Findamine asks guiding questions, offers Socratic hints, and models kind communication—never solving clues for the player, doing the creative work for the organizer, or replacing human judgment and effort.

---

## 2. Complete Feature-to-Research Provenance Matrix

This table maps every major Findamine feature (existing, held-for-release, and planned) to the academic research and professional best practices behind it, for publication on the in-app **Research & Provenance** page.

| Feature | Research & Best-Practice Foundation | Intended Positive Outcome |
| :--- | :--- | :--- |
| **GPS Real-World Scavenger Hunts & Hot/Cold Navigation** | Embodied cognition, place-based education, and outdoor/physical activity youth research | Increases outdoor movement, spatial reasoning, and shared physical presence instead of sedentary screen time. |
| **On-Device Photo Storage & Redacted Leaderboards for Minors** | COPPA, KWS (Kids Web Services) age-assurance standards, and child data-minimization best practices | Protects minor privacy and eliminates the social-comparison and image-anxiety loops of photo-sharing social apps. |
| **No Unsolicited Adult-to-Child Messaging (`canSendClubMessage`, `blockChildren`)** | Youth online-safety frameworks and child-protection-by-design standards | Prevents grooming and stranger contact while still letting kids participate in family, school, and club hunts. |
| **Opt-In Competitive Leagues (PR #39)** | Self-Determination Theory (SDT: autonomy) and social-comparison research | Prevents involuntary status anxiety; players choose *if* and *when* they want competitive comparison. |
| **Team Roles & Interdependent Play (PR #38 + Phase C)** | Cooperative learning theory (Johnson & Johnson: positive interdependence) and team-gaming research | Teaches division of labor, perspective-taking, and reliance on teammates rather than solo "carry" behavior. |
| **Clubs & Human-Moderated Galleries (PR #43)** | Community-of-practice theory and human-in-the-loop content moderation | Builds safe, interest-based local communities without unmoderated public feeds or algorithmic amplification. |
| **Choose-Your-Path / Branching Hunts (PR #40)** | SDT autonomy support and differentiated instruction | Increases intrinsic motivation and reduces boredom or frustration across different skill levels. |
| **Organizer Learning Rules & Standards Alignment (PR #42)** | Constructivist pedagogy and formative assessment best practices | Connects playful exploration directly to measurable classroom and curriculum goals. |
| **Creator Clue Reputation & Quality Signals (PR #44)** | Peer-review quality feedback and prosocial creator incentives | Rewards thoughtful, accurate, age-appropriate clue design rather than clickbait or volume. |
| **Scaffolded AI Hints, Builder Guardrails & `child-ai-policy` (`ai-mode-indicator`, `ai-prompt-templates`, `ai/feedback`)** | Cognitive offloading research (Risko & Gilbert), desirable difficulties (Bjork), and Vygotsky's Zone of Proximal Development (scaffolding) | Builds lifelong learning habits: AI nudges observation and reasoning instead of handing over answers, while keeping under-13 AI use strictly bounded. |
| **Quick-Pings & Preset Emoji Reactions (Phase A)** | AAC / scaffolded communication and safe peer-inclusion design | Lets under-13 players coordinate and encourage teammates safely without free-text COPPA exposure. |
| **Team Play Pact at Hunt Start (Phase A)** | Restorative practices research on co-created group norms | Increases buy-in and peer accountability because the team explicitly agrees on how they will treat each other. |
| **Pre-Send "Teammate Coach" Nudge (Phase B)** | Pre-posting reflective nudges ("hot-to-cold" impulse interruption) & autonomy-supportive framing (avoiding psychological reactance) | Reduces impulsive mean messages while teaching kids *how* to phrase disagreement or urgency constructively. |
| **Post-Send "Oops / Repair" Flow (Phase B)** | Restorative justice in education (repairing harm over exclusionary punishment) | Normalizes owning mistakes, reduces defensiveness, and teaches practical conflict repair. |
| **Co-op Scoring Multipliers, Shared Club Milestones & Post-Hunt Shout-Outs (Phase C)** | Cooperative-competition gaming research and gratitude/prosocial reflection interventions | Makes teamwork feel better and score better than lone-wolf play, and cements positive peer memories after each hunt. |

---

## 3. App-Wide Gap Audit (Mission vs. Current App)

Reviewing the current Findamine routes and components against the Mission, Vision, and Values reveals eight concrete gaps:

1. **No Public Mission, Vision, Values, or Provenance Surface**  
   * *Current state:* `src/app/` has `/safety`, `/privacy`, `/terms`, and `/creators/guidelines`, but nowhere does the app explain *why* Findamine exists, how it rejects social-media traps, or the research behind each feature.  
   * *Fix:* Add a public, linkable `/mission` (and `/provenance` section/alias) reachable from the top/bottom navigation, Settings, Onboarding, and Safety pages across Web, iOS, and Android.

2. **Under-13 Players Are Locked Out of Team Coordination**  
   * *Current state:* `blockChildren(user, "team chat")` in `src/app/api/v1/teams/[id]/chat/route.ts` blocks `child` accounts completely, leaving kids unable to signal teammates during a hunt.  
   * *Fix:* Phase A **Quick-Pings** + **Preset Reactions** + **Team Play Pact** (zero free text, COPPA-safe).

3. **Binary Chat Moderation (Hard Reject vs. Pass) Teaches Nothing**  
   * *Current state:* `assertCleanText` rejects disallowed messages with a flat error. Borderline unkind or bossy messages either slip through or produce a frustrating red error without guidance.  
   * *Fix:* Phase B **Pre-Send Teammate Coach** (private, friendly alternatives) + **Post-Send Oops / Repair**.

4. **No Positive-Socialization Incentives on the Team/Club Board**  
   * *Current state:* `TeamChat` (`src/components/social/team-chat.tsx`) is a plain chronological text box with no clue linking, no encouragement mechanics, and no recognition for helping teammates.  
   * *Fix:* Capped **Team Spirit** bonuses, Clue-anchored pings, and Post-Hunt **Shout-Outs**.

5. **Scoring & Leaderboards Still Center Individual/Raw-Point Competition**  
   * *Current state:* Even with Opt-in Leagues (PR #39), solo speed/points dominate, and teams don't yet get mechanical rewards for balanced participation or helping slower teammates finish.  
   * *Fix:* Phase C **Co-op Finish Bonus**, **Split-and-Share Relay Bonus**, and **Shared Club/Class Milestone Bar**.

6. **Team Roles Lack Mechanical Interdependence**  
   * *Current state:* Team Roles (PR #38) label roles on the roster/panel, but don't yet give each role a distinct, complementary team action during play.  
   * *Fix:* Phase C role perks (Navigator distance/ping boost, Solver unlock, Chronicler/Encourager board highlight).

7. **Missing Post-Hunt Reflection / Prosocial Closure**  
   * *Current state:* Finishing a hunt wraps up points and surveys (if enrolled), but misses a 30-second celebratory moment to thank teammates.  
   * *Fix:* Phase C **Post-Hunt Team Debrief & Preset Shout-Outs**.

8. **Research Telemetry Doesn't Capture Coaching or Cooperation Events Yet**  
   * *Current state:* `research-pulse.ts` and `research-export.ts` track enrollments, survey waves, and follows/crew links, not pre-send coaching acceptance, mistake repairs, or team-cohesion behaviors.  
   * *Fix:* Phase A `social_interaction_events` table (anonymized, IRB/consent-gated, no raw minor free text).
9. **AI Surfaces Don't Explicitly Teach *Anti-Offloading* Habits to Players & Creators**  
   * *Current state:* `ai-mode-indicator.tsx`, `ai-prompt-templates.tsx`, and `child-ai-policy.ts` enforce safety and boundaries, but the app doesn't yet explain *why* AI gives hints instead of answers or prompt players/creators to try their own reasoning first.  
   * *Fix:* Add a "Try First, Ask Second" Socratic hint pattern in play, a brief "Why AI asks instead of answers" callout in `ai-mode-indicator` / `/mission`, and ensure Teammate Coach (Phase B) offers **options to choose or edit** rather than silently auto-rewriting for the user.
