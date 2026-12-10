# Competitive Benchmark, Security & Accessibility Audit

> **Scope:** Evaluates Findamine (Live + Held PRs #20–#44 + PR #39) against leading geocaching, scavenger-hunt, and kid/family outdoor apps, plus summarizes the multi-agent Security and Accessibility audits.

---

## 1. Competitive Landscape Benchmarked

1. **Geocaching (Groundspeak)** — Global physical cache database, GPS compass navigation, offline maps (premium), physical logbooks, community-maintained caches.
2. **Goosechase** — Plug-and-play event & classroom scavenger hunts, photo/video/text/GPS/QR missions, live activity stream, real-time team leaderboard, template library.
3. **Actionbound** — Educational outdoor trails & interactive tours ("Bounds"), **full offline pre-download**, branching paths, quizzes, museum/school field-trip standard.
4. **Seek by iNaturalist** — Zero-account, COPPA-friendly nature discovery using camera recognition, personal field logbook, species badges, calm non-addictive exploration.
5. **Pokémon GO** — Mass-market outdoor GPS/AR exploration, Buddy walking rewards, Party Play co-op, Routes, dense landmark map.
6. **Munzee** — Physical/virtual QR + GPS treasure hunting, clans/co-op events, dense badge progression.

---

## 2. Feature-by-Feature Rating Matrix (1–5 Scale vs. Leading Apps)

**Scale:** `1` = Missing / Much Worse · `2` = Behind · `3` = Parity (Same) · `4` = Better · `5` = Best-in-Class

| Primary Feature | Best-in-Class Benchmark | Findamine (Current + Held PRs) | Rating (1–5) | Gap / Opportunity |
| :--- | :--- | :--- | :---: | :--- |
| **COPPA & Child Privacy by Architecture** | Seek by iNaturalist | On-device photos, redacted minor leaderboards, Quick-Pings + DB RLS child gate, KWS (#36/#37) | **5** | Finish #36/#37 webhook & full-data revocation fixes before enabling. |
| **Mental-Health & Anti-Addictive Design** | Seek by iNaturalist | No infinite scroll, no follower counts, no shame streaks, `/mission` transparency | **5** | Keep `/mission` strictly factual (`Live` vs `Coming Soon` vs `Planned`). |
| **Cooperative Team Cohesion & Kindness** | Pokémon GO (Party Play) | Team Roles (#38), Quick-Pings, Teammate Coach, Oops/Repair, Co-op Finish & Shout-Outs | **4** | Wire `TeamDebriefCard` & Quick-Pings directly into active `/play/[huntId]` HUD. |
| **Classroom & Learning Standards Alignment** | Actionbound | Organizer Learning Rules (#42), Standards pages, Discovery Journal (#25) | **4** | Connect Chronicler role (#38) to 1-tap Journal notes (#25). |
| **AI Coaching & Anti-Cognitive-Offloading** | *(Category-defining)* | Socratic hints, rule-based Teammate Coach with user choice, Research telemetry | **4** | Add explicit "Try First, Ask Second" Socratic hint UX in play. |
| **Outdoor GPS + Hot/Cold Navigation** | Geocaching | GPS arrival, hot/cold meter, scheduled releases (`ClueBoard`) | **3** | Add a simple compass bearing arrow for kids when GPS drifts near trees/buildings. |
| **Branching / Choose-Your-Path Storytelling** | Actionbound | Choose-Your-Path (#40) backend exists | **2** | Missing team voting UI in team mode so families don't split sessions unintentionally. |
| **Creator Clue Quality & Template Library** | Goosechase / Geocaching | Creator Reputation (#44) aggregates hunt ratings | **2** | Add 1-tap per-stop quality tags (*"Pin was off"*, *"Great riddle"*) & starter templates. |
| **Badges, Mascot & Discovery Logbook** | Seek / Munzee | Celebration Mascot (#23), Stamp-Sheet Badges (#28), Journal (#25) | **3** | Surface Mascot & Look Picker in onboarding and link Journal to post-hunt debrief. |
| **Accessibility & Outdoor Sunlight UX** | Actionbound / Seek | Good core HUD/tab bar; new `TeamChat` & `TeamDebriefCard` upgraded to 44px targets, `role="log"`, >=4.5:1 contrast | **4** | Run real mobile browser / VoiceOver pass on `settings/page.tsx` and `/play`. |
| **Offline Field Reliability** | **Actionbound** | Requires active network for play/chat/check-in | **1** | **Top Missing Feature:** Pre-cache active hunt clues + queue offline solves for parks/trails with spotty cell service. |
| **Zero-Account Try-Before-Signup** | **Seek by iNaturalist** | Requires sign-up/consent before playing | **1** | **Top Missing Feature:** Add a local-only "Try a 3-Stop Demo Hunt" (zero PII stored) for families & teachers evaluating the app. |
| **Checkpoint Variety (QR / Audio / AR)** | **Goosechase / Munzee** | GPS arrival + text/riddle + local photo check | **2** | Add optional QR-code check-in as a fallback when indoor/campus GPS is noisy. |
| **World Density (Ready-Made Local Hunts)** | **Geocaching / Pokémon GO** | Organizer/creator-built hunts | **2** | Grow local community library via Clubs (#43) and vetted public starter hunts. |
| **Post-Hunt Social Closure & Celebration** | Goosechase | `TeamDebriefCard` + Shout-Outs built, not yet mounted in hunt completion | **2** | Mount `TeamDebriefCard` + Mascot + Journal into one "Campfire" completion screen. |

---

## 3. Top 5 Missing Features to Prioritize Post-Saturday

1. **Offline Hunt Caching (like Actionbound):** Pre-download the active hunt's stops, clues, and map bounds when the player hits *Start Hunt*, and queue GPS/answer completions locally when cell signal drops.
2. **Trail-First HUD Integration (like Pokémon GO / Goosechase):** Move Quick-Pings directly onto `/play/[huntId]` auto-bound to the active stop, and mount `TeamDebriefCard` + Celebration Mascot + Journal on the hunt-complete screen.
3. **Indoor/Campus QR Check-In Fallback (like Goosechase / Munzee):** Let teachers/museums print a QR code for stops where GPS bounces indoors.
4. **Zero-Account "Try a Demo Hunt" (like Seek by iNaturalist):** Let parents and teachers test a 3-stop local sample hunt with zero account creation before committing.
5. **Team Fork Voting on Branching Hunts (`#40`):** Let teams vote on forks together instead of splitting into separate per-user branch states.

---

## 4. Security & Accessibility Fixes Applied in PR #39

* **COPPA DB + API Hardening:**
  * `chat/[messageId]/route.ts`: Blocked `edit` on non-`text` or retracted messages (closing the quick-ping-to-free-text bypass).
  * `097_social_cohesion_phase_a.sql`: Added `private.is_child_viewer()` to `messages_select_team_member` RLS policy and dropped direct `messages_insert_team_member` client inserts.
  * `react/route.ts` & `chat/[messageId]/route.ts` & `shoutouts/route.ts` & `098_social_cohesion_phase_c.sql`: Enforced `getBlockSets` / `is_blocked_between` and child-account text restrictions.
  * `quick-pings.ts`, `chat/route.ts`, `pact/route.ts`: Added consent/enrollment check for child telemetry, allowlisted `coach_category`, rate-limited `pact`, and deduplicated `pact_accepted` events.
* **App-Wide Security Fixes Also Included:**
  * `email.ts`: HTML-escaped `parentName` and `childName` in COPPA consent emails.
  * `registration.ts`: Enforced age checks when `dateOfBirth` is supplied for `parent`/`teacher`/`hunt_creator` roles.
  * `accommodations/route.ts`: Scoped teacher accommodation reads/writes to students on the teacher's own rosters.
* **Accessibility & Outdoor Mobile UX Fixes:**
  * `team-chat.tsx` & `team-debrief-card.tsx`: Upgraded touch targets to `>= 44px` (`min-h-11`), set `text-base` (16px) on inputs/selects to prevent iPhone Safari zoom, wrapped Quick-Pings, added `role="log" aria-live="polite"`, fixed internal scroll without window jumping, upgraded contrast to `text-gray-700+`, added visible error states, and hid decorative emojis from screen readers.
  * `mission/page.tsx`: Labeled every row `Live` / `Coming Soon` / `Planned`, used semantic `<h3>` + `<ul>`/`<li>`, and aligned AI/research claims strictly with what is built.
  * `play-hud.tsx`: Expanded `All clues` button to `min-h-11`.

### Remaining Items for Saturday's Merge onto `mk-bold/main`
1. Rebase PR #39 onto `mk-bold/main` (resolving `vercel.json` and `legal-links.tsx`) and renumber `097`/`098` to `098`/`099` if PR #25 (`097_discovery_journal.sql`) merges first.
2. Fix PR #36 KWS webhook (`payload.status.verified` / `transactionId`) and PR #37 full-data child revocation before turning KWS live.
3. Scoped teacher content queue (`content/route.ts`, `content/[id]/review/route.ts`), `pending_consent` API gating (`api-auth.ts`), and `reports/route.ts` target authorization on `mk-bold/main`.
