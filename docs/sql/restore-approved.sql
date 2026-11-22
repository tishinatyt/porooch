-- Step 1: inspect this SELECT result before running the UPDATE below.
-- Requires docs/sql/ingest-publication-safety.sql (ever_approved_at and transition audit).
-- It intentionally does not infer old approvals from updated_at or empty reviewed fields.
with evidence as (
 select e.id,e.source_id,e.title,e.city,e.starts_at,e.ends_at,e.status,
        greatest(coalesce(e.ever_approved_at,'-infinity'::timestamptz),
          coalesce((select max(a.created_at) from poruch_private.ingest_publication_audit a
                    where a.event_id=e.id and a.next_status='approved'),'-infinity'::timestamptz)) as approved_at,
        (select max(a.created_at) from poruch_private.ingest_publication_audit a
         where a.event_id=e.id and a.origin='moderator' and a.next_status in ('pending','rejected')) as moderator_unpublish_at
 from public.ingested_events e
)
select e.id,e.source_id,e.title,e.city,e.starts_at,e.ends_at,e.status,e.approved_at,e.moderator_unpublish_at
from evidence e
where e.approved_at>'-infinity'::timestamptz
  and e.status in ('pending','expired')
  and coalesce(e.ends_at,e.starts_at)>now()
  and (e.moderator_unpublish_at is null or e.moderator_unpublish_at<e.approved_at)
  and not poruch_private.ingest_is_hidden(to_jsonb((select x from public.ingested_events x where x.id=e.id)))
order by e.approved_at desc,e.id;

-- Step 2: run only after reviewing the candidate rows above.
begin;
with evidence as (
 select e.id,e.ever_approved_at,
        greatest(coalesce(e.ever_approved_at,'-infinity'::timestamptz),
          coalesce((select max(a.created_at) from poruch_private.ingest_publication_audit a
                    where a.event_id=e.id and a.next_status='approved'),'-infinity'::timestamptz)) as approved_at,
        (select max(a.created_at) from poruch_private.ingest_publication_audit a
         where a.event_id=e.id and a.origin='moderator' and a.next_status in ('pending','rejected')) as moderator_unpublish_at
 from public.ingested_events e
)
update public.ingested_events e
set status='approved',
    ever_approved_at=coalesce(e.ever_approved_at,v.approved_at),
    needs_review=true,
    review_requested_at=clock_timestamp(),
    review_changes='["incident_restore"]'::jsonb,
    reviewed_at=coalesce(e.reviewed_at,v.approved_at),
    updated_at=clock_timestamp()
from evidence v
where e.id=v.id
  and v.approved_at>'-infinity'::timestamptz
  and e.status in ('pending','expired')
  and coalesce(e.ends_at,e.starts_at)>now()
  and (v.moderator_unpublish_at is null or v.moderator_unpublish_at<v.approved_at)
  and not poruch_private.ingest_is_hidden(to_jsonb(e))
returning e.id,e.title,e.city,e.starts_at,e.ends_at,e.status,e.needs_review;
commit;
