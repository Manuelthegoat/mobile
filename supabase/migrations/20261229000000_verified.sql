-- Verified accounts. Someone links an account or website they already run, puts a code on it, and an editor
-- checks the code is there. No identity documents are collected. A tick adds no points and no reach.
-- Adds to the earlier files and leaves existing data alone.

alter table public.profiles add column verified_at timestamptz;
create table public.verifications (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  kind text not null default 'person' check (kind in ('person','brand')), link text not null default '',
  code text not null default 'FIT-' || upper(substr(md5(gen_random_uuid()::text), 1, 6)),
  status text not null default 'new' check (status in ('new','waiting','approved','declined')),
  why text not null default '', sent_at timestamptz, decided_at timestamptz);
create index on public.verifications (status, sent_at);
alter table public.verifications enable row level security;
revoke all on public.verifications from anon, authenticated;

create or replace function private.person(p public.profiles) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'username', p.username, 'name', p.name, 'avatar', p.avatar, 'sample', p.sample, 'verified', p.verified_at is not null) $$;

-- A tick vouches for a name. Change the name and it has to be checked again, so nobody can get
-- verified as themselves and then turn into someone famous.
create function private.renamed() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.name is distinct from old.name then
    new.verified_at := null;
    update public.verifications set status = 'waiting', sent_at = now(), why = '' where user_id = new.id and status in ('waiting','approved');
  end if;
  return new;
end $$;
create trigger fitcheck_renamed before update of name on public.profiles for each row execute function private.renamed();

-- Your own request. The first call makes your code.
create function public.verification() returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); v public.verifications;
begin
  insert into public.verifications (user_id) values (u) on conflict do nothing;
  select * into v from public.verifications where user_id = u;
  return jsonb_build_object('status', v.status, 'kind', v.kind, 'link', v.link, 'code', v.code, 'why', v.why);
end $$;
create function public.request_verification(p_kind text, p_link text) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); l text := btrim(coalesce(p_link, ''));
begin
  if l !~* '^https?://' then l := 'https://' || l; end if;
  l := regexp_replace(l, '^https?://', 'https://', 'i');
  if char_length(l) > 200 or l !~* '^https://[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}(/[^[:space:]]*)?$' then raise exception 'That link doesn’t look right. Try instagram.com/yourname.'; end if;
  if p_kind is null or p_kind not in ('person','brand') then raise exception 'Choose person or brand.'; end if;
  if exists (select 1 from public.verifications where user_id = u and status = 'approved') then raise exception 'You’re already verified.'; end if;
  insert into public.verifications (user_id) values (u) on conflict do nothing;
  update public.verifications set kind = p_kind, link = l, status = 'waiting', why = '', sent_at = now() where user_id = u;
end $$;

-- The team's side.
create function public.verify_queue() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.staff('editor');
begin
  return jsonb_build_object(
    'waiting', coalesce((select jsonb_agg(jsonb_build_object('user', private.person(v.user_id), 'kind', v.kind, 'link', v.link, 'code', v.code, 'sent', v.sent_at) order by v.sent_at) from (select * from public.verifications where status = 'waiting' order by sent_at limit 100) v), '[]'),
    'verified', coalesce((select jsonb_agg(private.person(p) order by p.verified_at desc) from (select * from public.profiles where verified_at is not null order by verified_at desc limit 200) p), '[]'));
end $$;
-- "sent" is the version the editor was looking at. If the person changed their name or link since, nothing is decided.
create function public.decide_verification(p_user uuid, p_ok boolean, p_sent timestamptz default null, p_why text default '') returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.staff('editor'); v public.verifications;
begin
  if p_ok is null then raise exception 'Choose yes or no.'; end if;
  if p_user = u and private.role(u) <> 'owner' then raise exception 'Someone else on the team has to check yours.'; end if;
  -- The profile is locked first, in the same order a rename locks things.
  perform 1 from public.profiles where id = p_user for update;
  select * into v from public.verifications where user_id = p_user for update;
  if v.status = 'waiting' then
    if v.sent_at is distinct from p_sent then raise exception 'They changed their request. Pull down to see the new one.'; end if;
  elsif v.status is distinct from 'approved' or p_ok then raise exception 'That request has already been handled.'; end if;
  update public.verifications set status = case when p_ok then 'approved' else 'declined' end, why = case when p_ok then '' else private.clean(p_why, 200) end, decided_at = now() where user_id = p_user;
  update public.profiles set verified_at = case when p_ok then now() end where id = p_user;
  perform private.note(p_user, case when p_ok then 'verified' when v.status = 'approved' then 'verify-off' else 'verify-no' end, null, case when p_ok then (select username from public.profiles where id = p_user) end);
  perform private.record(u, case when p_ok then 'verified' when v.status = 'approved' then 'tick removed' else 'verification declined' end, p_user::text);
end $$;

do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('verification','request_verification','verify_queue','decide_verification') loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
notify pgrst, 'reload schema';
