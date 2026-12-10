# Saturday Release, Held PR Integration & Looks v2 Handoff Note

> **For Tanner & Agents:** Everything here is held in Draft PR #39 (`feat/mission-provenance-social-design`) and is **not** merged to `main` or deployed live while the Friday experiment runs. We carefully reviewed your work across `tannernielson27/Findamine_Tanner` and `mk-bold/findamine` (PRs #8, #20, #23–#44) so nothing you built is overwritten or ignored.

---

## 1. Respecting & Preserving Your Existing Work
* **`tanner/main` vs `mk-bold/main` (`093`–`096`):** We know `mk-bold/main` already carries `093_safety_liability.sql`, `094_second_hunt_prerequisite.sql`, `095_app_feedback.sql`, and `096_safety_hardening.sql`, plus `vercel.json` cron config and `legal-links.tsx` updates. PR #39 will be rebased onto `mk-bold/main` on Saturday without overwriting any of those.
* **Migration Numbering:** Held PR #25 (`feat/responsive-journal`) uses `097_discovery_journal.sql`. Before running migrations on Saturday, we will renumber PR #39's `097`, `098`, and `099` migrations to `098`, `099`, `100` (after `097_discovery_journal.sql` lands).
* **Capacitor Native Apps (`PR #8` & `PR #25`):** Because `capacitor.config.ts` loads `https://findamine.app` live, all web features automatically appear on iOS and Android once deployed. We only need to merge #8 + #25 and run our Simulator/Emulator responsive pass before App Store / Play Store submission.

---

## 2. Blending "Looks v2" with Your `PR #26` (`looks.ts`)
Your architecture in `src/lib/themes/looks.ts` (`PALETTES`, `SHAPES`, `LOOK_FAMILIES`, `fm_look` cookie, WCAG contrast checks, and keeping appearance strictly separate from age-band permissions) is our foundation. For **Looks v2**, we plan 5 targeted visual upgrades on top of your code:
1. **Keep your 3 Look Names & Palettes:** *Explorer* (≤12), *Pulse* Day/Night (13–17), and *Field Guide* (18+), with subtle contrast tweaks (darker `#1F1B4B` hard-lip shadow on Explorer cards; juniper-led emphasis on Field Guide).
2. **Editorial Serif for Field Guide:** Swap `SHAPES.classic.fontDisplay` from `FREDOKA` to an editorial serif (`Fraunces` / `Newsreader`) so Explorer and Field Guide feel distinct, plus monospace for bearings/timers.
3. **De-hardcode `PlayHud` & `HuntSummary`:** Replace hardcoded `bg-white` / `bg-juniper-deep` with `--hud-surface` / skin finish tokens so Pulse Night and Explorer carry through into gameplay and completion.
4. **Illustrated SVG `PreviewTile`s in `LookPicker`:** Replace the abstract dot/bar tile with mini SVG trail scenes (keeping your Day/Night Pulse toggle).
5. **Lightweight Motion:** Rive trail mascot reaction for Explorer, radar proximity ring for Pulse, draw-in topo contours + passport stamp for Field Guide, and dotLottie only for big celebration moments.

---

## 3. Summary of What Was Built in Draft PR #39 (Phases A–D + `/mission`)
* **Public `/mission` Page:** Mission, Vision, 7 Core Values (anti-social-media, mental-health-first, anti-cognitive-offloading AI), and Feature-to-Research Provenance Matrix with honest `Live` / `Coming Soon` / `Planned` badges, linked in `LegalLinks` and `Settings`.
* **Phase A:** COPPA-safe `Quick-Pings`, `Preset Reactions`, `Team Play Pact`, `social_interaction_events` telemetry (gated by study enrollment for minors), and DB RLS (`private.is_child_viewer()`).
* **Phase B:** Private pre-send `Teammate Coach` + post-send `Edit` / `Take back` / `Reset` / `Check tone` repair loop.
* **Phase C:** `computeTeamSpiritPoints` (anti-spam caps), `computeCoopFinishBonus`, `computeSharedMilestoneProgress`, `TeamDebriefCard`, and preset `team_shoutouts`.
* **Phase D:** Multi-scope `CommunityBoard` (`global`, `hunt`, `find`), structured flagging with AI/rule moderation & creator/admin escalation (`evaluateBoardFlag`), and revisitable `HuntWrapupView` (Play-Style Archetypes, `N >= 4` Hunt Lessons, Famous Quotes, and explicit 13+ Photo Mosaic opt-in/hide toggle).
* **Routes Wired:** `/community` (Global board) and `/hunts/[id]/wrapup` (revisitable Campfire Memory wrap-up).

---

## 4. Saturday Merge & Deployment Checklist
1. Merge `mk-bold/main` (`093`–`096`) + PR #25 (`097_discovery_journal.sql`) + PR #26 (`looks.ts`) + PR #8 (`findamine.app` Capacitor URL).
2. Fix PR #36 KWS webhook (`payload.status.verified` / `transactionId`) and PR #37 full-data child revocation before enabling KWS.
3. Rebase PR #39 onto updated `main`, renumber migrations `097`–`099` → `098`–`100`, push migrations, and verify `vitest` + `tsc --noEmit` + Playwright/Simulator smoke test.
