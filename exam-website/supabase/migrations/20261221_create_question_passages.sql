-- ============================================================================
-- Migration: Shared Passages & Multi-Item Question Sets (`public.question_passages`)
-- Purpose:
--   1. Store reading passages, cloze texts (diary/email/article), and long
--      conversations ONCE in `public.question_passages` and link child questions
--      via `questions.passage_id` (`ON DELETE SET NULL`) so deleting a passage
--      never destroys child questions.
--   2. Store `passage_order` and local `blank_label` (e.g. "(1)", "(2)") on
--      `public.questions` for group-aware block shuffling and blank highlighting.
--   3. Extend `public.question_staging_items` with `passage_ref`,
--      `passage_payload`, `passage_order`, `blank_label`, and `set_label` so
--      drafts preserve passage links across Pause/Resume and Publish.
--   4. Enforce RLS on `public.question_passages` matching `public.questions`
--      and `public.categories` access rules.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Table: public.question_passages
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.question_passages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  title text,
  directions text,
  passage_type text NOT NULL DEFAULT 'reading'
    CHECK (passage_type IN ('reading', 'cloze', 'conversation')),
  passage_text text NOT NULL,
  set_label text,
  content_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_question_passages_category_id
  ON public.question_passages (category_id);

CREATE INDEX IF NOT EXISTS idx_question_passages_category_hash
  ON public.question_passages (category_id, content_hash);

-- Auto-update `updated_at`
CREATE OR REPLACE FUNCTION public.set_question_passages_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_question_passages_updated_at ON public.question_passages;
CREATE TRIGGER trg_question_passages_updated_at
  BEFORE UPDATE ON public.question_passages
  FOR EACH ROW
  EXECUTE FUNCTION public.set_question_passages_updated_at();

-- ----------------------------------------------------------------------------
-- 2. Link columns on public.questions (ON DELETE SET NULL for safe deletion)
-- ----------------------------------------------------------------------------
ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS passage_id uuid REFERENCES public.question_passages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS passage_order smallint,
  ADD COLUMN IF NOT EXISTS blank_label text;

CREATE INDEX IF NOT EXISTS idx_questions_passage_order
  ON public.questions (passage_id, passage_order)
  WHERE passage_id IS NOT NULL;

-- ----------------------------------------------------------------------------
-- 3. Draft / Staging columns on public.question_staging_items (if present)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'question_staging_items'
  ) THEN
    ALTER TABLE public.question_staging_items
      ADD COLUMN IF NOT EXISTS passage_ref text,
      ADD COLUMN IF NOT EXISTS passage_payload jsonb,
      ADD COLUMN IF NOT EXISTS passage_order smallint,
      ADD COLUMN IF NOT EXISTS blank_label text,
      ADD COLUMN IF NOT EXISTS set_label text;

    CREATE INDEX IF NOT EXISTS idx_question_staging_passage_ref
      ON public.question_staging_items (category_id, passage_ref)
      WHERE passage_ref IS NOT NULL;
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 4. Row Level Security (RLS) on public.question_passages
--    - SELECT: authenticated learners can read passages in active categories,
--      while admins and category owners/co-owners can read all accessible ones.
--    - INSERT / UPDATE / DELETE: strictly admins or category owners/co-owners.
-- ----------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON public.question_passages TO authenticated;

ALTER TABLE public.question_passages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Authenticated users can select accessible passages" ON public.question_passages;
CREATE POLICY "Authenticated users can select accessible passages"
  ON public.question_passages
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.categories c
      WHERE c.id = question_passages.category_id
        AND (
          c.is_active = true
          OR c.created_by = (SELECT auth.uid())
          OR (c.co_owners IS NOT NULL AND (SELECT auth.uid()) = ANY(c.co_owners))
          OR EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role = 'admin'
          )
        )
    )
  );

DROP POLICY IF EXISTS "Admins and category owners can insert passages" ON public.question_passages;
CREATE POLICY "Admins and category owners can insert passages"
  ON public.question_passages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.categories c
      WHERE c.id = question_passages.category_id
        AND (
          c.created_by = (SELECT auth.uid())
          OR (c.co_owners IS NOT NULL AND (SELECT auth.uid()) = ANY(c.co_owners))
          OR EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role = 'admin'
          )
        )
    )
  );

DROP POLICY IF EXISTS "Admins and category owners can update passages" ON public.question_passages;
CREATE POLICY "Admins and category owners can update passages"
  ON public.question_passages
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.categories c
      WHERE c.id = question_passages.category_id
        AND (
          c.created_by = (SELECT auth.uid())
          OR (c.co_owners IS NOT NULL AND (SELECT auth.uid()) = ANY(c.co_owners))
          OR EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role = 'admin'
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.categories c
      WHERE c.id = question_passages.category_id
        AND (
          c.created_by = (SELECT auth.uid())
          OR (c.co_owners IS NOT NULL AND (SELECT auth.uid()) = ANY(c.co_owners))
          OR EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role = 'admin'
          )
        )
    )
  );

DROP POLICY IF EXISTS "Admins and category owners can delete passages" ON public.question_passages;
CREATE POLICY "Admins and category owners can delete passages"
  ON public.question_passages
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.categories c
      WHERE c.id = question_passages.category_id
        AND (
          c.created_by = (SELECT auth.uid())
          OR (c.co_owners IS NOT NULL AND (SELECT auth.uid()) = ANY(c.co_owners))
          OR EXISTS (
            SELECT 1
            FROM public.profiles p
            WHERE p.id = (SELECT auth.uid())
              AND p.role = 'admin'
          )
        )
    )
  );
