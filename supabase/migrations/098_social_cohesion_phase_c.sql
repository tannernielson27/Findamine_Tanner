-- 098_social_cohesion_phase_c.sql
-- Phase C: Post-hunt preset teammate Shout-Outs (COPPA-safe for all ages).

CREATE TABLE IF NOT EXISTS public.team_shoutouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id UUID NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,
  from_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  to_user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  shoutout_key TEXT NOT NULL CHECK (shoutout_key IN (
    'great_spotter',
    'super_patient',
    'clutch_hint',
    'team_glue',
    'kind_leader'
  )),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (from_user_id <> to_user_id),
  UNIQUE (team_id, from_user_id, to_user_id, shoutout_key)
);

CREATE INDEX IF NOT EXISTS idx_team_shoutouts_team
  ON public.team_shoutouts (team_id, created_at DESC);

ALTER TABLE public.team_shoutouts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "team_shoutouts_select" ON public.team_shoutouts;
CREATE POLICY "team_shoutouts_select"
  ON public.team_shoutouts
  FOR SELECT
  USING (
    NOT private.is_blocked_between(team_shoutouts.from_user_id, private.user_id())
    AND NOT private.is_blocked_between(team_shoutouts.to_user_id, private.user_id())
    AND EXISTS (
      SELECT 1
      FROM public.team_members mem
      JOIN public.users u ON u.id = mem.user_id
      WHERE mem.team_id = team_shoutouts.team_id
        AND u.auth_id = auth.uid()
        AND mem.status = 'active'
    )
  );
