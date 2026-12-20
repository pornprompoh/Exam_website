-- ============================================================================
-- Migration: 1-Level Category Groups (`public.category_groups` + `categories.group_id`)
-- Purpose:
--   1. Add single-level organizational groups independent of `categories.is_active`.
--   2. Enforce case-insensitive unique group names per owner (`owner_id`).
--   3. Safe delete via `ON DELETE SET NULL` so categories return to "ยังไม่จัดกลุ่ม".
--   4. Enforce strict owner-only CRUD on `category_groups` via RLS and guard
--      `categories.group_id` against cross-account / unauthorized co-owner edits.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Create `public.category_groups`
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.category_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) > 0),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Unique case-insensitive group name per owner
CREATE UNIQUE INDEX IF NOT EXISTS uq_category_groups_owner_lower_name
  ON public.category_groups (owner_id, lower(btrim(name)));

-- Composite index for fast owner-scoped RLS lookups & ordered listing
CREATE INDEX IF NOT EXISTS idx_category_groups_owner_sort
  ON public.category_groups (owner_id, sort_order ASC, created_at ASC);

-- ----------------------------------------------------------------------------
-- 2. Add `group_id` to `public.categories` (ON DELETE SET NULL) + FK Index
-- ----------------------------------------------------------------------------
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS group_id uuid REFERENCES public.category_groups(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_categories_group_id
  ON public.categories (group_id);

-- ----------------------------------------------------------------------------
-- 3. Row Level Security (RLS) on `public.category_groups`
-- ----------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON public.category_groups TO authenticated;

ALTER TABLE public.category_groups ENABLE ROW LEVEL SECURITY;

-- SELECT: owner, admins, or co-owners of any category referencing this group
DROP POLICY IF EXISTS "Category groups select own, shared, or admin" ON public.category_groups;
CREATE POLICY "Category groups select own, shared, or admin"
  ON public.category_groups
  FOR SELECT
  TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
    OR EXISTS (
      SELECT 1
      FROM public.profiles p
      WHERE p.id = (SELECT auth.uid())
        AND p.role = 'admin'
    )
    OR EXISTS (
      SELECT 1
      FROM public.categories c
      WHERE c.group_id = category_groups.id
        AND (SELECT auth.uid()) = ANY (COALESCE(c.co_owners, ARRAY[]::uuid[]))
    )
  );

-- INSERT: strictly owner_id = auth.uid()
DROP POLICY IF EXISTS "Category groups insert own" ON public.category_groups;
CREATE POLICY "Category groups insert own"
  ON public.category_groups
  FOR INSERT
  TO authenticated
  WITH CHECK (
    owner_id = (SELECT auth.uid())
  );

-- UPDATE: strictly owner_id = auth.uid() (both USING and WITH CHECK prevent owner reassignment)
DROP POLICY IF EXISTS "Category groups update own" ON public.category_groups;
CREATE POLICY "Category groups update own"
  ON public.category_groups
  FOR UPDATE
  TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
  )
  WITH CHECK (
    owner_id = (SELECT auth.uid())
  );

-- DELETE: strictly owner_id = auth.uid()
DROP POLICY IF EXISTS "Category groups delete own" ON public.category_groups;
CREATE POLICY "Category groups delete own"
  ON public.category_groups
  FOR DELETE
  TO authenticated
  USING (
    owner_id = (SELECT auth.uid())
  );

-- ----------------------------------------------------------------------------
-- 4. Guard `public.categories.group_id` against unauthorized / cross-account edits
--    Works seamlessly alongside existing RLS policies on `public.categories`:
--    - Co-owners can still update allowed columns without losing access
--    - Only primary owner (`created_by`) or `admin` can change `group_id`
--    - Non-null `group_id` must belong to the acting user (`owner_id = auth.uid()`)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.guard_category_group_assignment()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_is_admin boolean := false;
  v_target_owner uuid;
BEGIN
  -- Allow privileged SQL Editor / service_role migrations where auth.uid() is NULL
  IF v_uid IS NULL THEN
    RETURN NEW;
  END IF;

  -- Skip check if UPDATE did not modify group_id
  IF TG_OP = 'UPDATE' AND NEW.group_id IS NOT DISTINCT FROM OLD.group_id THEN
    RETURN NEW;
  END IF;

  -- Skip check if INSERT leaves group_id NULL
  IF TG_OP = 'INSERT' AND NEW.group_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = v_uid
      AND p.role = 'admin'
  ) INTO v_is_admin;

  -- On UPDATE, only primary owner or admin may modify group_id
  IF TG_OP = 'UPDATE' AND OLD.created_by IS DISTINCT FROM v_uid AND NOT v_is_admin THEN
    RAISE EXCEPTION 'เฉพาะเจ้าของหลักหรือผู้ดูแลระบบเท่านั้นที่สามารถเปลี่ยนกลุ่มของหมวดหมู่นี้ได้'
      USING ERRCODE = '42501';
  END IF;

  -- On INSERT, only primary owner or admin may assign a non-null group_id
  IF TG_OP = 'INSERT' AND NEW.created_by IS DISTINCT FROM v_uid AND NOT v_is_admin THEN
    RAISE EXCEPTION 'ไม่สามารถกำหนดกลุ่มให้หมวดหมู่ของบัญชีอื่นได้'
      USING ERRCODE = '42501';
  END IF;

  -- Prevent cross-account group assignment: target group must be owned by the acting user
  IF NEW.group_id IS NOT NULL THEN
    SELECT g.owner_id
      INTO v_target_owner
      FROM public.category_groups g
     WHERE g.id = NEW.group_id;

    IF v_target_owner IS NULL OR v_target_owner IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'ไม่สามารถย้ายหมวดหมู่ไปยังกลุ่มของบัญชีอื่นได้'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_category_group_assignment ON public.categories;
CREATE TRIGGER trg_guard_category_group_assignment
  BEFORE INSERT OR UPDATE ON public.categories
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_category_group_assignment();
