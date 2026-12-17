-- 只用於獨立展示庫，由擁有者執行。專用登入角色需先建立，不授予其他角色。
BEGIN;
DO $$
BEGIN
  IF current_database() <> 'focusflow_showcase' THEN
    RAISE EXCEPTION '僅可在獨立展示資料庫安裝';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS public.ff_tour_catalog (
  id integer GENERATED ALWAYS AS IDENTITY (START WITH 3) PRIMARY KEY CHECK (id >= 3),
  youtube text NOT NULL CHECK (youtube ~ '^[a-zA-Z0-9_-]{11}$'),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 200),
  cues jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(cues)='array' AND jsonb_array_length(cues)<=2000),
  published_at timestamptz NOT NULL DEFAULT now(),
  published_by text NOT NULL CHECK (length(published_by)=43),
  withdrawn_at timestamptz,
  withdrawn_by text CHECK (length(withdrawn_by)=43),
  CHECK ((withdrawn_at IS NULL) = (withdrawn_by IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS ff_tour_one_live ON public.ff_tour_catalog(youtube) WHERE withdrawn_at IS NULL;
CREATE INDEX IF NOT EXISTS ff_tour_active_id ON public.ff_tour_catalog(id) WHERE withdrawn_at IS NULL;
REVOKE ALL ON public.ff_tour_catalog FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO ff_tour_catalog;
GRANT SELECT(id,youtube,title,cues,published_at,withdrawn_at),
  INSERT(youtube,title,cues,published_by),UPDATE(withdrawn_at,withdrawn_by)
  ON public.ff_tour_catalog TO ff_tour_catalog;
COMMIT;
