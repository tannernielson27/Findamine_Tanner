-- 099_community_boards_and_wrapup.sql
-- Phase D: Global, Per-Hunt & Per-Find Message Boards, AI-Assisted Moderation & Escalation,
-- and Revisitable Hunt Wrap-Up Preferences.

-- 1) Multi-scope community message boards
CREATE TABLE IF NOT EXISTS public.community_board_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope_type TEXT NOT NULL CHECK (scope_type IN ('global', 'hunt', 'find')),
  hunt_id UUID REFERENCES public.hunts(id) ON DELETE CASCADE,
  find_id UUID REFERENCES public.finds(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  message_type TEXT NOT NULL DEFAULT 'text'
    CHECK (message_type IN ('text', 'quick_ping', 'quote')),
  quick_ping_key TEXT,
  message TEXT NOT NULL,
  is_famous_quote BOOLEAN NOT NULL DEFAULT false,
  moderation_status TEXT NOT NULL DEFAULT 'approved'
    CHECK (moderation_status IN ('approved', 'pending_review', 'rejected', 'retracted')),
  moderation_reason TEXT,
  escalated_to_creator BOOLEAN NOT NULL DEFAULT false,
  edited_at TIMESTAMPTZ,
  retracted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_community_board_scope_created
  ON public.community_board_posts (scope_type, hunt_id, find_id, created_at DESC);

ALTER TABLE public.community_board_posts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "community_board_posts_select" ON public.community_board_posts;
CREATE POLICY "community_board_posts_select"
  ON public.community_board_posts
  FOR SELECT
  USING (
    private.user_role() IN ('admin', 'researcher')
    OR (
      community_board_posts.moderation_status = 'approved'
      AND (NOT private.is_child_viewer() OR community_board_posts.message_type <> 'text')
      AND NOT private.is_blocked_between(community_board_posts.user_id, private.user_id())
    )
  );

-- 2) Structured flagging + AI moderation audit & creator/admin escalation
CREATE TABLE IF NOT EXISTS public.community_post_flags (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.community_board_posts(id) ON DELETE CASCADE,
  reporter_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  reason_category TEXT NOT NULL CHECK (
    reason_category IN ('harassment', 'profanity', 'spoiler', 'unsafe_stop', 'other')
  ),
  reason_detail TEXT,
  ai_decision TEXT NOT NULL CHECK (ai_decision IN ('approved', 'rejected', 'escalated')),
  ai_rationale TEXT,
  escalated_to_creator BOOLEAN NOT NULL DEFAULT false,
  escalated_to_admin BOOLEAN NOT NULL DEFAULT false,
  resolved_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (post_id, reporter_id)
);

ALTER TABLE public.community_post_flags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "community_post_flags_staff_select" ON public.community_post_flags;
CREATE POLICY "community_post_flags_staff_select"
  ON public.community_post_flags
  FOR SELECT
  USING (
    private.user_role() IN ('admin', 'researcher')
    OR reporter_id = private.user_id()
  );

-- 3) Hunt Wrap-Up sharing & privacy preferences (per hunt, per player)
CREATE TABLE IF NOT EXISTS public.hunt_wrapup_preferences (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hunt_id UUID NOT NULL REFERENCES public.hunts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  share_photos_in_mosaic BOOLEAN NOT NULL DEFAULT true,
  share_results_anonymously BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (hunt_id, user_id)
);

ALTER TABLE public.hunt_wrapup_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "hunt_wrapup_prefs_self" ON public.hunt_wrapup_preferences;
CREATE POLICY "hunt_wrapup_prefs_self"
  ON public.hunt_wrapup_preferences
  FOR ALL
  USING (user_id = private.user_id() OR private.user_role() = 'admin')
  WITH CHECK (user_id = private.user_id() OR private.user_role() = 'admin');
