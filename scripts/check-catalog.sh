#!/usr/bin/env bash
# 僅在無網路、暫存資料目錄的本機容器執行，完全不讀取服務連線設定。
set -euo pipefail
id=$(docker run -d --rm --network none --tmpfs /var/lib/postgresql/data \
  -e POSTGRES_PASSWORD="$(openssl rand -hex 24)" -e POSTGRES_DB=focusflow_showcase pgvector/pgvector:pg16)
trap 'docker stop -t 2 "$id" >/dev/null' EXIT
for n in {1..50}; do
  if docker exec "$id" pg_isready -h 127.0.0.1 -U postgres -d focusflow_showcase >/dev/null; then break; fi
  sleep .3
done
db(){ docker exec -i "$id" psql -X -v ON_ERROR_STOP=1 -U postgres -d "$1"; }
guard=$(db postgres <sql/tour-catalog.sql 2>&1 || true)
grep -q '僅可在獨立展示資料庫安裝' <<<"$guard"
db focusflow_showcase <<'SQL'
CREATE ROLE ff_tour_catalog LOGIN NOINHERIT;
CREATE EXTENSION vector;
SQL
db focusflow_showcase <sql/tour-catalog.sql
db focusflow_showcase <sql/tour-catalog.sql
db focusflow_showcase <<'SQL'
SET ROLE ff_tour_catalog;
INSERT INTO public.ff_tour_catalog(youtube,title,cues,published_by)
VALUES ('testvideo17','課程','[]',repeat('x',43)) RETURNING id,title;
SELECT id,title,youtube,cues FROM public.ff_tour_catalog WHERE withdrawn_at IS NULL;
UPDATE public.ff_tour_catalog SET withdrawn_at=now(),withdrawn_by=repeat('x',43) WHERE id=3 AND withdrawn_at IS NULL RETURNING id;
DO $$
BEGIN
  IF (SELECT count(*) FROM public.ff_tour_catalog WHERE withdrawn_at IS NOT NULL AND id=3) <> 1 OR
     has_table_privilege(current_user,'public.ff_tour_catalog','DELETE') OR
     has_column_privilege(current_user,'public.ff_tour_catalog','published_by','SELECT') OR
     has_column_privilege(current_user,'public.ff_tour_catalog','cues','UPDATE') THEN
    RAISE EXCEPTION '權限或下架驗證失敗';
  END IF;
END $$;
SQL
