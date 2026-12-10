-- 097_social_cohesion_phase_a.sql
-- Phase A: Safe Quick-Pings (all ages including child accounts), Preset Emoji Reactions,
-- Co-created Team Play Pacts, Clue-Anchored messages, and anonymized/consent-safe
-- social interaction telemetry.

-- 1) Extend team_messages for structured message types & optional clue anchoring
ALTER TABLE public.team_messages
  ADD COLUMN IF NOT EXISTS message_type TEXT NOT NULL DEFAULT 'text'
    CHECK (message_type IN ('text', 'quick_ping', 'system_event', 'repair_reset')),
  ADD COLUMN IF NOT EXISTS quick_ping_key TEXT,
  ADD COLUMN IF NOT EXISTS clue_index INTEGER CHECK (clue_index IS NULL OR clue_index >= 1),
  ADD COLUMN IF NOT EXISTS edited_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS retracted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS replaces_message_id UUID REFERENCES public.team_messages(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_team_messages_team_created
  ON public.team_messages (team_id, created_at DESC);

-- COPPA DB-level guard: child accounts can never SELECT free-text rows (even via Realtime),
-- and direct browser INSERTs on team_messages are revoked so all writes go through the API.
CREATE OR REPLACE FUNCTION private.is_child_viewer()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    private.user_role() = 'child'
    OR EXISTS (
      SELECT 1
      FROM public.user_profiles up
      WHERE up.user_id = private.user_id()
        AND up.effective_band = 'child'
    );
$$;

REVOKE ALL ON FUNCTION private.is_child_viewer() FROM public;
GRANT EXECUTE ON FUNCTION private.is_child_viewer() TO anon, authenticated, service_role;

DROP POLICY IF EXISTS "messages_insert_team_member" ON public.team_messages;

DROP POLICY IF EXISTS "messages_select_team_member" ON public.team_messages;
CREATE POLICY "messages_select_team_member"
  ON public.team_messages
  FOR SELECT
  USING (
    private.user_role() = 'admin'
    OR (
      team_messages.moderation_status <> 'removed'
      AND (NOT private.is_child_viewer() OR team_messages.message_type <> 'text')
      AND (
        (
          private.is_team_member(team_messages.team_id)
          AND NOT private.is_blocked_between(team_messages.user_id, private.user_id())
        )
        OR private.teacher_oversees_team(team_messages.team_id)
      )
    )
  );

-- 2) Preset emoji reactions (fixed whitelist prevents free-text abuse)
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

ALTER TABLE public.team_message_reactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "team_message_reactions_select" ON public.team_message_reactions;
CREATE POLICY "team_message_reactions_select"
  ON public.team_message_reactions
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.team_messages tm
      JOIN public.team_members mem ON mem.team_id = tm.team_id
      JOIN public.users u ON u.id = mem.user_id
      WHERE tm.id = team_message_reactions.message_id
        AND u.auth_id = auth.uid()
        AND mem.status = 'active'
    )
  );

-- 3) Co-created Team Play Pact acceptances
CREATE TABLE IF NOT EXISTS public.team_play_pacts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  pact_version TEXT NOT NULL DEFAULT 'v1',
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (team_id, user_id, pact_version)
);

CREATE INDEX IF NOT EXISTS idx_team_play_pacts_team_user
  ON public.team_play_pacts (team_id, user_id);

ALTER TABLE public.team_play_pacts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "team_play_pacts_select" ON public.team_play_pacts;
CREATE POLICY "team_play_pacts_select"
  ON public.team_play_pacts
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.team_members mem
      JOIN public.users u ON u.id = mem.user_id
      WHERE mem.team_id = team_play_pacts.team_id
        AND u.auth_id = auth.uid()
        AND mem.status = 'active'
    )
  );

-- 4) Research telemetry for social coaching, quick-pings, reactions, and repair.
--    Stores structured event metadata only (never raw minor free text).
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
  category_tag TEXT,
  is_child_account BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_social_events_type_created
  ON public.social_interaction_events (event_type, created_at DESC);

ALTER TABLE public.social_interaction_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "social_interaction_events_staff_select" ON public.social_interaction_events;
CREATE POLICY "social_interaction_events_staff_select"
  ON public.social_interaction_events
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1
      FROM public.users u
      WHERE u.auth_id = auth.uid()
        AND u.role IN ('admin', 'researcher')
        AND u.deleted_at IS NULL
    )
  );
