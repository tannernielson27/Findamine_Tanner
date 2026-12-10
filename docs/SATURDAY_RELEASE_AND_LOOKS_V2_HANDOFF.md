# Saturday Release, Held PR Reconciliation & Looks v2 Handoff

> **Status:** Held off `main` and production while the Friday experiment runs.  
> **Note on PR #39 naming:** There are **two different PR #39s**—track them by repository:
> - `tannernielson27/Findamine_Tanner#39` (`feat/mission-provenance-social-design`): `/mission`, Social Cohesion Phases A–C, and Phase D (currently **held at code level** via `communityPhaseDReady() === false`).
> - `mk-bold/findamine#39` (`feat/opt-in-leagues`): Opt-In Friendly Leagues (held behind flag).

---

## 1. Honest Reconciliation: What Is Ready vs. Held vs. Prototype

| Workstream / Repo & PR | Actual Verified Status | What Remains Before Live Release |
| :--- | :--- | :--- |
| **`mk-bold/main` (`caef42f`)** | Live production base (already includes `093`–`096`, `vercel.json` cron config, `legal-links.tsx`) | Rebase `Findamine_Tanner#39` onto `mk-bold/main` on Saturday without overwriting `093`–`096` or cron config. |
| **Mission & Social (`Findamine_Tanner#39`) — `/mission`, Phases A–C** | Implemented with unit tests (`19/19` passing) & `tsc --noEmit` passing | Rebase onto `mk-bold/main`, renumber `097`–`099` migrations cleanly after `097_discovery_journal.sql`, and run real end-to-end tests in browser/device. |
| **Phase D (`Findamine_Tanner#39`) — `/community`, `/hunts/[id]/wrapup`, `/api/v1/boards*`** | **Held closed (`404`) by `communityPhaseDReady() === false`.** Moderation uses deterministic rules (not yet live LLM review), and the Shared Photo Mosaic is currently a preference/consent toggle rather than a full uploaded-photo gallery. | Finish real LLM moderation wiring, connect `TeamDebriefCard` / `computeCoopFinishBonus` into hunt completion summary, audit RLS/auth, and run end-to-end Playwright checks before flipping `communityPhaseDReady()`. |
| **Discovery Journal & Responsive (`mk-bold/findamine#25`)** | Held draft PR (`097_discovery_journal.sql`, landscape explore map & scrollable offline fix) | Manual browser check on journal page; exclude/gate child access as designed. |
| **Tanner's 3 Age Looks (`mk-bold/findamine#26`)** | Held draft PR (`looks.ts`: Explorer, Pulse Day/Night, Field Guide behind `FINDAMINE_LOOKS_ENABLED=1`) | Resolve Mark's 5 product decisions in PR #26, then layer **Looks v2** upgrades (Section 2 below). |
| **Consent & KWS (`mk-bold/findamine#24, #36, #37`)** | Held draft PRs | Fix `#36` KWS webhook (`payload.status.verified` / `transactionId`), fix `#37` full-data child revocation/error handling, verify sandbox E2E before enabling. |
| **Gameplay & Community PRs (`mk-bold/findamine#20, #23, #27–#35, #38–#44`)** | Individual held draft PRs (badges, celebration buddy, auth/TOTP/Turnstile/email fixes, team roles, leagues, branching, learning rules, clubs, reputation) | Audit cross-PR migration order, security/auth (`#31/#33/#34`), and wire roles/clubs/milestones into the live play loop. |
| **iOS & Android Capacitor (`mk-bold/findamine#8`)** | Capacitor wrapper loading `https://findamine.app` live | Merge `#8` + `#25`, then test real iOS Simulator & Android Emulator across phone/tablet sizes, GPS, Camera, haptics, and store compliance before App Store / Play Store submission. |

---

## 2. Blending "Looks v2" with Tanner's PR #26 (`looks.ts`)
Tanner's `src/lib/themes/looks.ts` architecture (`PALETTES`, `SHAPES`, `LOOK_FAMILIES`, `fm_look` cookie, WCAG contrast checks, and keeping appearance strictly separate from permissions) stays as the foundation. Planned **Looks v2** upgrades on top of PR #26:
1. Keep Tanner's 3 look names & palettes (*Explorer*, *Pulse Day/Night*, *Field Guide*), darkening Explorer card shadows (`#1F1B4B`) and shifting Field Guide emphasis toward juniper green.
2. Give **Field Guide** an editorial **serif** display font instead of sharing Fredoka with kids, plus tabular monospace for bearings/timers.
3. De-hardcode `PlayHud` and `HuntSummary` so Pulse Night and Explorer carry into active play and completion screens.
4. Upgrade `LookPicker`'s `PreviewTile` from abstract dots to mini illustrated SVG trail scenes (keeping the Day/Night toggle).
5. Add lightweight Rive/dotLottie celebration & proximity motion where appropriate, respecting `prefers-reduced-motion`.

---

## 3. Saturday Merge Order (Verify Against Live `mk-bold/main` Before Executing)
1. Audit and merge live bugfixes & consent prerequisites (`#31`, `#35`, `#20`, `#27`, `#24`, fixed `#36`/`#37`).
2. Merge `#25` (`097_discovery_journal.sql`), `#26` (`looks.ts`), and `#8` (Capacitor `findamine.app` URL).
3. Rebase `Findamine_Tanner#39` onto updated `mk-bold/main`, renumber `097`–`099` → `098`–`100` (after verifying `supabase/migrations/`), push migrations, and test Web + iOS + Android end-to-end.
