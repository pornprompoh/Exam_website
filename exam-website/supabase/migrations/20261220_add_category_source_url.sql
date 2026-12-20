-- ============================================================================
-- Migration: Optional Source URL Column on `public.categories`
-- Purpose:
--   1. Store reference/source links (e.g. Google Drive, Facebook, SlideShare)
--      separately from `description` so student cards remain clean and uncluttered.
--   2. Restrict non-empty values to safe `http://` or `https://` URLs at DB level.
-- ============================================================================

ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS source_url text DEFAULT NULL;

ALTER TABLE public.categories
  DROP CONSTRAINT IF EXISTS categories_source_url_http_check;

ALTER TABLE public.categories
  ADD CONSTRAINT categories_source_url_http_check CHECK (
    source_url IS NULL
    OR btrim(source_url) = ''
    OR source_url ~* '^https?://'
  );
