-- ============================================================================
-- Migration: Option Order Lock (`shuffle_options`) for Questions & Staging
-- Purpose:
--   1. Add `shuffle_options boolean NOT NULL DEFAULT true` to `public.questions`
--      so questions with "All/None of the above" or cross-choice references
--      ("ข้อ ก และ ข ถูก", "Both A and B") preserve their original option order.
--   2. Add `shuffle_options boolean NOT NULL DEFAULT true` to
--      `public.question_staging_items` so AI-extracted drafts keep the lock flag
--      before publishing into `public.questions`.
--   3. Backfill from legacy `is_options_randomized` where already locked (`false`)
--      so existing locked questions remain locked seamlessly.
-- ============================================================================

-- 1. Main questions table
ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS shuffle_options boolean NOT NULL DEFAULT true;

-- Backfill any existing rows previously locked via `is_options_randomized = false`
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'questions'
      AND column_name = 'is_options_randomized'
  ) THEN
    UPDATE public.questions
       SET shuffle_options = false
     WHERE is_options_randomized = false
       AND shuffle_options = true;
  END IF;
END $$;

-- Partial index for fast filtering of locked questions per category
CREATE INDEX IF NOT EXISTS idx_questions_category_locked_options
  ON public.questions (category_id)
  WHERE shuffle_options = false;

-- 2. Staging table (only if present in project)
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name = 'question_staging_items'
  ) THEN
    ALTER TABLE public.question_staging_items
      ADD COLUMN IF NOT EXISTS shuffle_options boolean NOT NULL DEFAULT true;

    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'question_staging_items'
        AND column_name = 'is_options_randomized'
    ) THEN
      UPDATE public.question_staging_items
         SET shuffle_options = false
       WHERE is_options_randomized = false
         AND shuffle_options = true;
    END IF;
  END IF;
END $$;
