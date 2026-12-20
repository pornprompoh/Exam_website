-- ============================================================================
-- Migration: Lightweight Post-Exam User Feedback System (`public.user_feedback`)
--            + Cross-Device First-Exam Prompt Dismissal Sync (`profiles` + RPC)
-- Purpose:
--   1. Store optional-per-field feedback while requiring at least 1 of
--      (rating, feeling_text, message) at the database level.
--   2. Strictly enforce RLS: authenticated users can INSERT their own feedback
--      with status='new' only; ONLY Admins can SELECT, UPDATE status, or DELETE.
--   3. Safely sync first-exam prompt dismissal across devices via a dedicated
--      SECURITY DEFINER RPC without exposing `profiles.role` to client updates.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Table: public.user_feedback
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  rating smallint CHECK (rating IS NULL OR rating BETWEEN 1 AND 5),
  category text CHECK (category IS NULL OR category IN ('general', 'bug', 'feature', 'exam_content')),
  feeling_text text CHECK (feeling_text IS NULL OR char_length(feeling_text) <= 2000),
  message text CHECK (message IS NULL OR char_length(message) <= 2000),
  context_page text CHECK (context_page IS NULL OR char_length(context_page) <= 200),
  context_meta jsonb DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'done')),
  created_at timestamptz NOT NULL DEFAULT now(),

  -- Require at least one meaningful answer across rating, feeling_text, or message
  CONSTRAINT user_feedback_has_content CHECK (
    rating IS NOT NULL
    OR nullif(btrim(feeling_text), '') IS NOT NULL
    OR nullif(btrim(message), '') IS NOT NULL
  )
);

-- Indexes for fast Admin inbox filtering, `new` badge count, and user FK lookups
CREATE INDEX IF NOT EXISTS idx_user_feedback_status_created
  ON public.user_feedback (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_user_feedback_user_id
  ON public.user_feedback (user_id);

CREATE INDEX IF NOT EXISTS idx_user_feedback_created_at
  ON public.user_feedback (created_at DESC);

-- ----------------------------------------------------------------------------
-- 2. Row Level Security (RLS) on `public.user_feedback`
-- ----------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_feedback TO authenticated;

ALTER TABLE public.user_feedback ENABLE ROW LEVEL SECURITY;

-- INSERT: authenticated users only, strictly their own user_id and status = 'new'
DROP POLICY IF EXISTS "Authenticated users can insert own feedback" ON public.user_feedback;
CREATE POLICY "Authenticated users can insert own feedback"
  ON public.user_feedback
  FOR INSERT
  TO authenticated
  WITH CHECK (
    (SELECT auth.uid()) IS NOT NULL
    AND user_id = (SELECT auth.uid())
    AND status = 'new'
  );

-- SELECT: strictly Admins only
DROP POLICY IF EXISTS "Admins can select all user feedback" ON public.user_feedback;
CREATE POLICY "Admins can select all user feedback"
  ON public.user_feedback
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.role = 'admin'
    )
  );

-- UPDATE: strictly Admins only (both USING and WITH CHECK)
DROP POLICY IF EXISTS "Admins can update user feedback" ON public.user_feedback;
CREATE POLICY "Admins can update user feedback"
  ON public.user_feedback
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.role = 'admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.role = 'admin'
    )
  );

-- DELETE: strictly Admins only
DROP POLICY IF EXISTS "Admins can delete user feedback" ON public.user_feedback;
CREATE POLICY "Admins can delete user feedback"
  ON public.user_feedback
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.role = 'admin'
    )
  );

-- ----------------------------------------------------------------------------
-- 3. Cross-Device First-Exam Prompt Dismissal Sync (`profiles` + Dedicated RPC)
--    Using a narrow SECURITY DEFINER RPC ensures regular users can ONLY set
--    their own `feedback_prompt_dismissed_at` without touching `profiles.role`.
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS feedback_prompt_dismissed_at timestamptz DEFAULT NULL;

CREATE OR REPLACE FUNCTION public.mark_feedback_prompt_dismissed()
RETURNS timestamptz
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_dismissed_at timestamptz;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'กรุณาเข้าสู่ระบบก่อนดำเนินการ'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.profiles
     SET feedback_prompt_dismissed_at = COALESCE(feedback_prompt_dismissed_at, now())
   WHERE id = v_uid
  RETURNING feedback_prompt_dismissed_at INTO v_dismissed_at;

  RETURN v_dismissed_at;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_feedback_prompt_dismissed() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mark_feedback_prompt_dismissed() TO authenticated;
