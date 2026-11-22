-- READ-ONLY DIAGNOSTICS FIRST. This time window finds CANDIDATES, NOT proof of prior approval.
-- Existing ingest_item_core cleared reviewed_at/reviewed_by. Its observations store hashes only.
-- poruch_private.admin_audit logs native events (cancel/restore), NOT external moderation.
-- Thus neither updated_at nor a missing moderator identifies a formerly approved external event.
with incident as (select timestamptz '2026-11-18 13:09:00+00' as started_at), candidates as (
 select e.* from public.ingested_events e cross join incident i where e.status='pending'
  and e.updated_at>=i.started_at-interval '5 minutes' and e.updated_at<i.started_at+interval '24 hours'
)
select e.id,e.title,e.city,e.starts_at,e.source_id,e.updated_at,e.reviewed_at,e.reviewed_by,
 e.observations,e.source_keys,false as proven_approved_before_incident,
 count(*) over(partition by e.city) as candidates_in_city,
 count(*) filter(where e.starts_at>now()) over(partition by e.city) as future_candidates_in_city
from candidates e order by e.city,e.updated_at,e.id;

-- READ ONLY: evidence remaining after the incident. Non-null moderation fields alone do not
-- prove approval at 13:09: a record could have been manually unpublished before that time.
select e.city,count(*) as pending_total,count(*) filter(where e.starts_at>now()) as pending_future,
 count(*) filter(where e.reviewed_at is not null) as with_moderation_timestamp,
 count(*) filter(where e.reviewed_by is not null) as with_moderator
from public.ingested_events e where e.status='pending' group by e.city order by e.city;

-- Надёжно восстановить прежний approved по этим полям нельзя.
-- Вариант 1: получить UUID из резервной копии/PITR на момент ДО 13:09 UTC, используя
-- отдельный восстановленный экземпляр, без отката текущей базы и потери новых данных.
-- Вариант 2: вручную проверить кандидатов и явно утвердить список UUID.
-- Старые журналы workflow показывали только счётчики источников, не историю статусов.

-- выполнять после проверки
-- Apply ingest-publication-safety.sql first. Replace the EMPTY UUID array with VERIFIED IDs.
-- Empty array is deliberately a no-op. Never replace this with all pending or updated_at alone.
begin;
with verified_ids(id) as (select unnest(array[]::uuid[]))
update public.ingested_events as e set status='approved',needs_review=true,
 review_requested_at=clock_timestamp(),review_changes='["incident_restore"]'::jsonb,
 reviewed_at=now(),reviewed_by=auth.uid(),updated_at=now()
from verified_ids v where e.id=v.id and e.status='pending' and e.starts_at>now()
 and not poruch_private.ingest_is_hidden(to_jsonb(e))
returning e.id,e.title,e.city,e.starts_at;
commit;
