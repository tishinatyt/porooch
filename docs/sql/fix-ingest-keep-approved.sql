-- Apply after docs/sql/ingest-publication-safety.sql.
-- Keeps collector refreshes from changing moderation fields and remembers categories
-- explicitly changed by an admin. Scoped to Porooch ingested_events only.
begin;
create or replace function poruch_private.ingest_protect_publication() returns trigger
language plpgsql security definer set search_path='' as $fn$
declare
 v_source uuid;
 v_token uuid;
 v_blocked boolean;
 v_changes jsonb;
 v_collector boolean;
begin
 v_source:=nullif(current_setting('poruch.ingest_source',true),'')::uuid;
 v_token:=nullif(current_setting('poruch.ingest_token',true),'')::uuid;
 v_collector:=v_source is not null or coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role','')='service_role';
 if current_setting('poruch.expiring',true)='true' then v_collector:=false; end if;

 -- The category control in moderation/published admin is an editorial override.
 if TG_OP='UPDATE' and not v_collector and new.category is distinct from old.category then
  new.raw_data:=coalesce(new.raw_data,'{}'::jsonb)||jsonb_build_object('moderation_manual_category',true);
 end if;

 if v_collector then
  select r.blocked into v_blocked from poruch_private.ingest_publication_runs r
   where r.source_id=v_source and r.run_token=v_token and r.mode='collect';
  v_blocked:=coalesce(v_blocked,true);
  if TG_OP='UPDATE' then
   if new.raw_data->>'moderation_reason'='hidden' then
    new.status:='rejected';
   elsif old.status='approved' then
    new.status:='approved';
    new.reviewed_at:=old.reviewed_at;
    new.reviewed_by:=old.reviewed_by;
    new.ever_approved_at:=coalesce(old.ever_approved_at,old.reviewed_at,now());
    new.needs_review:=old.needs_review;
    new.review_requested_at:=old.review_requested_at;
    new.review_changes:=old.review_changes;
    if old.raw_data->>'moderation_manual_category'='true' then
     new.category:=old.category;
     new.raw_data:=coalesce(new.raw_data,'{}'::jsonb)||jsonb_build_object('moderation_manual_category',true);
    end if;
    if v_blocked then new.event_status:=old.event_status; end if;
    if not v_blocked and poruch_private.ingest_material(to_jsonb(old)) is distinct from poruch_private.ingest_material(to_jsonb(new)) then
     select coalesce(jsonb_agg(a.key),'[]'::jsonb) into v_changes
      from jsonb_each(poruch_private.ingest_material(to_jsonb(old))) as a(key,value)
      where a.value is distinct from poruch_private.ingest_material(to_jsonb(new))->a.key;
     new.needs_review:=true;
     new.review_requested_at:=clock_timestamp();
     new.review_changes:=v_changes;
    end if;
   elsif v_blocked then
    new.status:=old.status;
    new.needs_review:=old.needs_review;
    new.reviewed_at:=old.reviewed_at;
    new.reviewed_by:=old.reviewed_by;
    new.event_status:=old.event_status;
    new.review_requested_at:=old.review_requested_at;
    new.review_changes:=old.review_changes;
    new.ever_approved_at:=old.ever_approved_at;
   end if;
  elsif v_blocked and new.status='approved' then
   new.status:='pending';
  end if;
 end if;

 if new.status='approved' then new.ever_approved_at:=coalesce(new.ever_approved_at,clock_timestamp()); end if;
 if TG_OP='UPDATE' and (old.status is distinct from new.status or old.needs_review is distinct from new.needs_review) then
  insert into poruch_private.ingest_publication_audit(event_id,source_id,previous_status,next_status,previous_review,next_review,actor,origin)
  values(new.id,new.source_id,old.status,new.status,old.needs_review,new.needs_review,auth.uid(),
   case when current_setting('poruch.expiring',true)='true' then 'expire' when v_collector then 'collector' else 'moderator' end);
 end if;
 return new;
end $fn$;
commit;
