# Findamine Social Coaching, Messaging & Team Cohesion Design

> **Status:** Planned (held off `main` until after the active Friday event).  
> **Builds on:** `src/components/social/team-chat.tsx`, `src/app/api/v1/teams/[id]/chat/route.ts`, `src/lib/social/clubs.ts` (PR #43), `team-roles` (PR #38), `opt-in-leagues` (PR #39), `research-export.ts`.

---

## Architecture Overview (3 Phases)

* **Phase A — Foundation (Safe Inclusion, Norms & Telemetry):** Quick-Pings for all ages (including `child`), Preset Emoji Reactions, Team Play Pact, Clue-Anchored Tags, and Research Interaction Telemetry (`social_interaction_events`).
* **Phase B — Friendly Coaching & Mistake Repair:** Private Pre-Send "Teammate Coach" (non-judgmental rewrites), Post-Send "Oops / Repair" flow (edit, retract, or reset chip), Bystander De-escalation Chips, and Clean-Play Streak protection (no points for being mean first).
* **Phase C — Cooperative Competition & Team Cohesion:** Co-op Finish & Relay bonuses, Shared Club/Class Milestone bar, Interdependent Team Role perks, and 30-second Post-Hunt Team Shout-Outs.

---

## Phase A Detailed Specification (Schema + API + UI Flow)

### 1. Database Migration: `supabase/migrations/097_social_cohesion_phase_a.sql`

```sql
-- 097_social_cohesion_phase_a.sql
-- Adds Quick-Pings, Clue-Anchored messages, Preset Reactions, Team Play Pacts,
-- and IRB/consent-safe social interaction telemetry.

-- 1) Extend team_messages for structured message types (safe for child accounts)
ALTER TABLE public.team_messages
  ADD COLUMN IF NOT EXISTS message_type TEXT NOT NULL DEFAULT 'text'
    CHECK (message_type IN ('text', 'quick_ping', 'system_event', 'repair_reset')),
  ADD COLUMN IF NOT EXISTS quick_ping_key TEXT,
  ADD COLUMN IF NOT EXISTS clue_index INTEGER,
  ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS retracted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS replaces_message_id UUID REFERENCES public.team_messages(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_team_messages_team_created
  ON public.team_messages (team_id, created_at DESC);

-- 2) Preset emoji reactions (fixed whitelist prevents abuse/moderation risk)
CREATE TABLE IF NOT EXISTS public.team_message_reactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id UUID NOT NULL REFERENCES public.team_messages(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  reaction_key TEXT NOT NULL CHECK (reaction_key IN ('thumbs_up', 'celebrate', 'fire', 'eyes', 'question')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (message_id, user_id, reaction_key)
);

CREATE INDEX IF NOT EXISTS idx_team_message_reactions_msg
  ON public.team_message_reactions (message_id);

-- 3) Co-created Team Play Pact acceptances
CREATE TABLE IF NOT EXISTS public.team_play_pacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  pact_version TEXT NOT NULL DEFAULT 'v1',
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (team_id, user_id, pact_version)
);

-- 4) Research telemetry for social coaching, quick-pings, reactions, and repair
--    Stores ONLY structured event metadata (never raw free text from minors).
CREATE TABLE IF NOT EXISTS public.social_interaction_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  team_id UUID REFERENCES public.teams(id) ON DELETE SET NULL,
  hunt_id UUID REFERENCES public.hunts(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL CHECK (event_type IN (
    'pact_accepted',
    'quick_ping_sent',
    'reaction_toggled',
    'coach_shown',
    'coach_accepted_rewrite',
    'coach_self_edited',
    'coach_sent_anyway',
    'coach_cancelled',
    'repair_prompted',
    'message_edited',
    'message_retracted',
    'reset_chip_sent',
    'bystander_deescalate_sent',
    'shoutout_sent'
  )),
  category_tag TEXT, -- e.g. 'heading_to_clue', 'need_hint', 'frustration', 'celebrate'
  is_child_account BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_social_events_type_created
  ON public.social_interaction_events (event_type, created_at DESC);
```

*(Note: RLS policies on `team_message_reactions` and `team_play_pacts` mirror active-team membership on `team_messages`; `social_interaction_events` is insert-via-API and readable only by `admin`/`researcher` roles, filtered by `isTestAccount` during export.)*

---

### 2. Preset Quick-Pings & Reactions (COPPA-Safe Catalog)

Defined in a shared constant module (`src/lib/social/quick-pings.ts`):

* **Quick-Pings** (available to **all** ages, including `child` accounts):
  1. `heading_to_clue`: *"Heading to Clue #X"* (optional `clue_index`)
  2. `found_something`: *"Found something!"*
  3. `need_hint`: *"Need a hint here"*
  4. `wait_up`: *"Wait up—almost there!"*
  5. `on_my_way`: *"On my way!"*
  6. `great_job`: *"Nice find, team!"*
* **Bystander / De-escalation Quick-Pings** (available to all ages):
  * `focus_next`: *"Let's check the next clue together!"*
  * `check_in`: *"Everyone doing okay?"*
* **Preset Reactions:**
  * `thumbs_up` (👍), `celebrate` (🎉), `fire` (🔥), `eyes` (👀), `question` (❓).

---

### 3. API & Safety Rules (`src/app/api/v1/teams/[id]/chat/`)

1. **`POST /api/v1/teams/[id]/chat`**:
   * Accepts `{ message_type: 'text' | 'quick_ping', message?: string, quick_ping_key?: string, clue_index?: number }`.
   * **COPPA gate:**
     * If `user.role === 'child'`, **reject `message_type === 'text'`** with `403` (keeping `blockChildren` for free text).
     * **Allow `message_type === 'quick_ping'`** for `child` accounts if `quick_ping_key` is in the server-side whitelist! Render text from the whitelist server-side so no arbitrary text can ever be injected.
   * Logs `quick_ping_sent` into `social_interaction_events` (non-blocking).
2. **`POST /api/v1/teams/[id]/chat/[messageId]/react`**:
   * Toggles a whitelisted `reaction_key` for an active team member (including `child` accounts).
   * Logs `reaction_toggled`.
3. **`POST /api/v1/teams/[id]/pact`**:
   * Records `team_play_pacts` acceptance and logs `pact_accepted`.
4. **Team Spirit Caps (Anti-Spam):**
   * Server enforces a per-hunt cap (e.g., max 1 Team Spirit point per clue for a helpful ping, max 5 reaction points per hunt) so rapid tapping never turns into point farming.

---

### 4. UI Flow in `TeamChat` (`src/components/social/team-chat.tsx`)

1. **First-Visit Team Play Pact Banner/Sheet:**
   * Shown once per team before the player sends their first message or ping:
     * *1. Share clues, don't spoil them.*
     * *2. Keep everyone in the loop.*
     * *3. Lift teammates up—if you slip, own it and reset.*
   * Single **"I'm in!"** button dismisses it and logs acceptance.
2. **Quick-Ping Strip (Always Visible Above Input):**
   * Horizontally scrollable row of large, thumb-friendly chips (*"Heading to Clue..."*, *"Found something!"*, *"Need a hint"*, *"Wait up!"*, *"Nice find!"*).
   * For `child` accounts, the free-text `<input>` is replaced with a friendly note: *"Quick-Pings & Reactions keep team chat safe for explorers under 13."*
3. **Message Cards + Reaction Bar:**
   * `quick_ping` and `system_event` messages render as compact, color-coded pills/cards (distinct from chat bubbles).
   * Every message shows a compact `+` / emoji reaction bar underneath with live counts.
   * Optional `@Clue #` chip selector lets players anchor a ping or message to a specific stop on `ClueBoard`.

---

## Phase B & C Summary (Queued After Phase A)

* **Phase B (Coaching & Repair):**
  * Add `POST /api/v1/teams/[id]/chat/coach-check` (fast lightweight classifier + rewrite generator) that runs before `POST /chat` when `message_type === 'text'`.
  * Returns `{ status: 'ok' | 'coach' | 'block', category?, alternatives?: string[] }`.
  * Add **"Edit / Take Back / Send Reset"** actions on the sender's own recent messages, plus a soft **"Check tone"** button alongside Report for teammates.
  * Protect **Clean Play Streak** when a sender accepts a rewrite or sends a reset (no points awarded for triggering a coach).
* **Phase C (Co-op Game Rules):**
  * Co-op Finish Bonus & Relay Bonus in hunt scoring.
  * Shared Club/Class Milestone progress bar on Club & Team dashboards.
  * Mechanical Team Role perks (Navigator, Solver, Chronicler).
  * 30-second Post-Hunt Team Debrief with 1-tap preset Shout-Outs.
