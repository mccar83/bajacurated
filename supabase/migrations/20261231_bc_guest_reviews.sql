-- Baja Curated: token-based post-tour feedback and consent-based moderation.
-- Independent single-use invitations per guest in a completed reservation group; no public customer data by default.
begin;
create schema if not exists bc_review_private;
revoke all on schema bc_review_private from public, anon, authenticated;
grant usage on schema bc_review_private to anon, authenticated;
create table if not exists bc_review_private.reviews (
  id uuid primary key default gen_random_uuid(),
  group_key text not null,
  guest_slot smallint not null check (guest_slot between 1 and 50),
  unique(group_key,guest_slot),
  booking_id uuid not null,
  booking_date date not null,
  completion_confirmed_at timestamptz,
  completion_confirmed_by uuid,
  token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '60 days'),
  invited_at timestamptz,
  submitted_at timestamptz,
  rating smallint check (rating between 1 and 5),
  guide_rating smallint check (guide_rating between 1 and 5),
  vehicle_rating smallint check (vehicle_rating between 1 and 5),
  route_rating smallint check (route_rating between 1 and 5),
  value_rating smallint check (value_rating between 1 and 5),
  recommendation smallint check (recommendation between 0 and 10),
  comment text check (char_length(comment) <= 2000),
  private_comment text check (char_length(private_comment) <= 2000),
  display_name text check (char_length(display_name) <= 80),
  publication_consent boolean not null default false,
  published_at timestamptz,
  resolved_at timestamptz,
  check (published_at is null or (submitted_at is not null and publication_consent and length(trim(coalesce(comment,''))) > 0))
);
alter table bc_review_private.reviews enable row level security;
revoke all on bc_review_private.reviews from public, anon, authenticated;
create index if not exists bc_reviews_published_idx on bc_review_private.reviews(published_at desc) where published_at is not null;

-- Privileged functions live in the non-exposed schema; all administrator operations check actual auth and role.
create or replace function bc_review_private.assert_admin() returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if auth.uid() is null or not coalesce(public.is_bc_admin(),false) or coalesce(auth.jwt()->>'is_anonymous','false')='true' then
    raise exception 'Administrator required' using errcode='42501';
  end if;
end
$$;
create or replace function bc_review_private.issue(p_booking_id uuid,p_count integer default 1,p_confirm_completed boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare b public.bc_bookings%rowtype; g text; needs_confirmation boolean;
begin
  perform bc_review_private.assert_admin();
  if p_count is null or p_count not between 1 and 50 then raise exception 'Participant count must be 1–50' using errcode='22023'; end if;
  select * into b from public.bc_bookings where id = p_booking_id;
  if not found or b.status is null or b.status not in ('completed','confirmed','pending') or b.booking_date > (now() at time zone 'America/Mazatlan')::date then
    raise exception 'Reservation must be a non-cancelled past or current tour' using errcode='22023';
  end if;
  g := coalesce(nullif(b.group_ref::text,''),nullif(b.booking_ref::text,''),b.id::text);
  if exists(select 1 from public.bc_bookings q where coalesce(nullif(q.group_ref::text,''),nullif(q.booking_ref::text,''),q.id::text)=g and (q.status is null or q.status not in ('completed','cancelled','pending','confirmed') or (q.status<>'cancelled' and q.booking_date > (now() at time zone 'America/Mazatlan')::date))) then
    raise exception 'Review invitations require all non-cancelled tour dates to have arrived' using errcode='22023';
  end if;
  select exists(select 1 from public.bc_bookings q where coalesce(nullif(q.group_ref::text,''),nullif(q.booking_ref::text,''),q.id::text)=g and q.status in ('pending','confirmed')) into needs_confirmation;
  if needs_confirmation and p_confirm_completed is distinct from true then
    raise exception 'Confirm the actual tour ended before inviting; payments remain unchanged' using errcode='22023';
  end if;
  -- A retry or an increase in participant count only creates missing slots.
  -- Existing tokens and answers are never overwritten or removed.
  insert into bc_review_private.reviews(group_key,guest_slot,booking_id,booking_date,completion_confirmed_at,completion_confirmed_by)
    select g,s,b.id,b.booking_date,case when needs_confirmation then now() end,case when needs_confirmation then auth.uid() end from generate_series(1,p_count) s
    on conflict(group_key,guest_slot) do nothing;
  return coalesce((select jsonb_agg(to_jsonb(r) order by r.guest_slot) from bc_review_private.reviews r where r.group_key=g),'[]'::jsonb);
end
$$;
create or replace function bc_review_private.admin_list() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform bc_review_private.assert_admin();
  return coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc) from bc_review_private.reviews r),'[]'::jsonb);
end
$$;
create or replace function bc_review_private.moderate(p_id uuid,p_action text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r bc_review_private.reviews%rowtype;
begin
  perform bc_review_private.assert_admin();
  if p_action='publish' then
    update bc_review_private.reviews set published_at=coalesce(published_at,now())
      where id=p_id and submitted_at is not null and publication_consent and length(trim(coalesce(comment,'')))>0 returning * into r;
  elsif p_action='unpublish' then
    update bc_review_private.reviews set published_at=null where id=p_id returning * into r;
  elsif p_action='invited' then
    update bc_review_private.reviews set invited_at=coalesce(invited_at,now()) where id=p_id returning * into r;
  elsif p_action='renew' then
    update bc_review_private.reviews set token=replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      expires_at=now()+interval '60 days', invited_at=null where id=p_id and submitted_at is null and expires_at<=now() returning * into r;
  elsif p_action='resolve' then
    update bc_review_private.reviews set resolved_at=coalesce(resolved_at,now()) where id=p_id and submitted_at is not null returning * into r;
  elsif p_action='reopen' then
    update bc_review_private.reviews set resolved_at=null where id=p_id and submitted_at is not null returning * into r;
  else raise exception 'Invalid action' using errcode='22023';
  end if;
  if not found then raise exception 'Action unavailable' using errcode='22023'; end if;
  return to_jsonb(r);
end
$$;
-- Anonymous operations are deliberately capability-authorized, not identity-authorized.
-- The 256-bit random invitation token is required and never returned by either public endpoint.
create or replace function bc_review_private.status(p_token text) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select case when submitted_at is not null then 'submitted' when expires_at <= now() then 'expired' else 'ready' end
    from bc_review_private.reviews where token=p_token and p_token ~ '^[a-f0-9]{64}$'),'invalid');
$$;
create or replace function bc_review_private.submit(p_token text,p_rating integer,p_comment text,p_name text,p_consent boolean,p_guide integer,p_vehicle integer,p_route integer,p_value integer,p_recommendation integer,p_private_comment text)
returns text language plpgsql security definer set search_path = '' as $$
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' or p_rating is null or p_rating not between 1 and 5
    or (p_guide is not null and p_guide not between 1 and 5) or (p_vehicle is not null and p_vehicle not between 1 and 5)
    or (p_route is not null and p_route not between 1 and 5) or (p_value is not null and p_value not between 1 and 5)
    or (p_recommendation is not null and p_recommendation not between 0 and 10)
    or char_length(coalesce(p_comment,'')) > 2000 or char_length(coalesce(p_private_comment,'')) > 2000 or char_length(coalesce(p_name,'')) > 80 or p_consent is null then
    return 'invalid';
  end if;
  update bc_review_private.reviews set rating=p_rating,guide_rating=p_guide,vehicle_rating=p_vehicle,route_rating=p_route,value_rating=p_value,recommendation=p_recommendation,comment=trim(coalesce(p_comment,'')),private_comment=trim(coalesce(p_private_comment,'')),
    display_name=case when p_consent then nullif(trim(coalesce(p_name,'')),'') else null end,
    publication_consent=p_consent,submitted_at=now()
    where token=p_token and submitted_at is null and expires_at > now();
  if found then return 'submitted'; end if;
  return bc_review_private.status(p_token);
end
$$;
create or replace function bc_review_private.public_list() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('rating',r.rating,'comment',r.comment,
    'display_name',coalesce(r.display_name,'')) order by r.published_at desc),'[]'::jsonb)
  from (select rating,comment,display_name,booking_date,published_at from bc_review_private.reviews
      where publication_consent and published_at is not null and submitted_at is not null
        and length(trim(coalesce(comment,'')))>0 order by published_at desc limit 50) r;
$$;
-- Only invoker wrappers are exposed to PostgREST. No direct table access for app roles.
create or replace function public.bc_review_issue(p_booking_id uuid,p_count integer default 1,p_confirm_completed boolean default false) returns jsonb language sql security invoker set search_path='' as $$select bc_review_private.issue(p_booking_id,p_count,p_confirm_completed)$$;
create or replace function public.bc_review_admin_list() returns jsonb language sql security invoker set search_path='' as $$select bc_review_private.admin_list()$$;
create or replace function public.bc_review_moderate(p_id uuid,p_action text) returns jsonb language sql security invoker set search_path='' as $$select bc_review_private.moderate(p_id,p_action)$$;
create or replace function public.bc_review_status(p_token text) returns text language sql security invoker set search_path='' as $$select bc_review_private.status(p_token)$$;
create or replace function public.bc_review_submit(p_token text,p_rating integer,p_comment text,p_name text,p_consent boolean,p_guide integer,p_vehicle integer,p_route integer,p_value integer,p_recommendation integer,p_private_comment text) returns text language sql security invoker set search_path='' as $$select bc_review_private.submit(p_token,p_rating,p_comment,p_name,p_consent,p_guide,p_vehicle,p_route,p_value,p_recommendation,p_private_comment)$$;
create or replace function public.bc_review_public_list() returns jsonb language sql security invoker set search_path='' as $$select bc_review_private.public_list()$$;
revoke execute on all functions in schema bc_review_private from public,anon,authenticated;
revoke execute on function public.bc_review_issue(uuid,integer,boolean),public.bc_review_admin_list(),public.bc_review_moderate(uuid,text),
  public.bc_review_status(text),public.bc_review_submit(text,integer,text,text,boolean,integer,integer,integer,integer,integer,text),public.bc_review_public_list() from public,anon,authenticated;
grant execute on function bc_review_private.issue(uuid,integer,boolean),bc_review_private.admin_list(),bc_review_private.moderate(uuid,text),
  public.bc_review_issue(uuid,integer,boolean),public.bc_review_admin_list(),public.bc_review_moderate(uuid,text) to authenticated;
grant execute on function bc_review_private.status(text),bc_review_private.submit(text,integer,text,text,boolean,integer,integer,integer,integer,integer,text),bc_review_private.public_list(),
  public.bc_review_status(text),public.bc_review_submit(text,integer,text,text,boolean,integer,integer,integer,integer,integer,text),public.bc_review_public_list() to anon,authenticated;
commit;
