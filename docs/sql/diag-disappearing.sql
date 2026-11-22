-- Read-only Porooch ingestion diagnostics. First run docs/sql/apply-2026-11-22.sql.
-- The publication audit only provides history from when that SQL was applied.
with approvals as (
 select e.id,e.source_id,e.title,e.city,e.starts_at,e.ends_at,e.status,
        greatest(coalesce(e.ever_approved_at,'-infinity'::timestamptz),
                 coalesce(max(a.created_at) filter(where a.next_status='approved'),'-infinity'::timestamptz)) as approved_at
 from public.ingested_events e left join poruch_private.ingest_publication_audit a on a.event_id=e.id
 group by e.id
)
select status as current_status,count(*) as events from approvals
where approved_at between now()-interval '7 days' and now() group by status order by status;

with approvals as (
 select e.id,e.source_id,e.title,e.city,e.starts_at,e.ends_at,e.status,
        greatest(coalesce(e.ever_approved_at,'-infinity'::timestamptz),
                 coalesce(max(a.created_at) filter(where a.next_status='approved'),'-infinity'::timestamptz)) as approved_at
 from public.ingested_events e left join poruch_private.ingest_publication_audit a on a.event_id=e.id
 group by e.id
)
select id,source_id,title,city,starts_at,ends_at,approved_at,status as current_status from approvals
where approved_at between now()-interval '7 days' and now() order by approved_at desc,id;

select 'source_id + external_id' as duplicate_key,source_id::text||':'||external_id as key_value,
 count(*) as rows,array_agg(id order by id) as event_ids,array_agg(status order by id) as statuses
from public.ingested_events where source_id is not null and external_id is not null
group by source_id,external_id having count(*)>1
union all
select 'source_url',source_url,count(*),array_agg(id order by id),array_agg(status order by id)
from public.ingested_events where nullif(btrim(source_url),'') is not null
group by source_url having count(*)>1 order by duplicate_key,key_value;

with approvals as (
 select e.id,e.source_id,e.title,greatest(coalesce(e.ever_approved_at,'-infinity'::timestamptz),
        coalesce((select max(a.created_at) from poruch_private.ingest_publication_audit a where a.event_id=e.id and a.next_status='approved'),'-infinity'::timestamptz)) as approved_at
 from public.ingested_events e
)
select e.id,e.source_id,e.title,e.approved_at,a.created_at as changed_at,a.previous_status,a.next_status,a.origin,a.actor
from approvals e join poruch_private.ingest_publication_audit a on a.event_id=e.id
where e.approved_at>'-infinity'::timestamptz and a.created_at>e.approved_at and a.previous_status is distinct from a.next_status
order by a.created_at desc,e.id;
