-- Fitcheck IRL: events, scouts, consent, best-dressed voting, the passport. Also Fit of the Day, trending,
-- collections and the moderation desk. Adds to the first migration and leaves existing data alone.
-- Same rule as before: tables are closed, and the app only talks to the functions listed at the end.

/* ---------------------------------------------------------------- tables */
-- Owners run the team, editors publish and moderate, scouts hand in photos.
-- The first owner is added by hand in the SQL Editor; see the README.
create table public.team (user_id uuid primary key references public.profiles(id) on delete cascade, role text not null check (role in ('owner','editor','scout')), created_at timestamptz not null default now());

create table public.events (
  id bigint generated always as identity primary key,
  title text not null check (char_length(title) between 1 and 60), city text not null default '', venue text not null default '',
  organiser text not null default '', about text not null default '', adults boolean not null default true,
  starts_at timestamptz not null, awards text[] not null,
  status text not null default 'draft' check (status in ('draft','listed','voting','done')), ends_at timestamptz,
  door_code text not null default upper(substr(md5(gen_random_uuid()::text), 1, 6)),
  created_by uuid references public.profiles(id) on delete set null, created_at timestamptz not null default now(),
  check (status <> 'voting' or ends_at is not null));
create index on public.events (status, starts_at);
create table public.looks (
  id bigint generated always as identity primary key,
  event_id bigint not null references public.events(id) on delete cascade,
  image text not null unique, palette text[] not null default '{}', note text not null default '',
  scout uuid references public.profiles(id) on delete set null,
  -- "invited" is who the scout says it is. "wearer" is only set once that person has agreed to be named.
  invited uuid references public.profiles(id) on delete set null, wearer uuid references public.profiles(id) on delete set null,
  awards text[] not null default '{}', pick text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','removed')), created_at timestamptz not null default now());
create index on public.looks (event_id, status);
create index on public.looks (wearer);
create index on public.looks (scout);
-- Kept apart from the photo, so a permission can be checked, narrowed or withdrawn on its own.
create table public.consents (
  look_id bigint primary key references public.looks(id) on delete cascade,
  code text not null unique default upper(substr(md5(gen_random_uuid()::text), 1, 10)),
  featured boolean not null check (featured), adult boolean not null check (adult), commercial boolean not null default false,
  recorded_by uuid references public.profiles(id) on delete set null, recorded_at timestamptz not null default now(), withdrawn_at timestamptz);
create table public.ballots (event_id bigint references public.events(id) on delete cascade, award text, user_id uuid references public.profiles(id) on delete cascade, look_id bigint not null references public.looks(id) on delete cascade, created_at timestamptz not null default now(), primary key (event_id, award, user_id));
create index on public.ballots (look_id);
create table public.honours (event_id bigint not null references public.events(id) on delete cascade, award text not null, look_id bigint not null references public.looks(id) on delete cascade, votes int, primary key (event_id, award, look_id));
create index on public.honours (look_id);
create table public.going (event_id bigint references public.events(id) on delete cascade, user_id uuid references public.profiles(id) on delete cascade, primary key (event_id, user_id));
create table public.stamps (event_id bigint references public.events(id) on delete cascade, user_id uuid references public.profiles(id) on delete cascade, created_at timestamptz not null default now(), primary key (event_id, user_id));
create index on public.stamps (user_id);

create table public.fotd (day date primary key, fit_id bigint not null references public.fits(id) on delete cascade, picked_by uuid references public.profiles(id) on delete set null);
create index on public.fotd (fit_id);
create table public.collections (id bigint generated always as identity primary key, user_id uuid not null references public.profiles(id) on delete cascade, name text not null check (char_length(name) between 1 and 40), open boolean not null default false, created_at timestamptz not null default now());
create index on public.collections (user_id);
create table public.collected (collection_id bigint references public.collections(id) on delete cascade, fit_id bigint references public.fits(id) on delete cascade, created_at timestamptz not null default now(), primary key (collection_id, fit_id));
create index on public.collected (fit_id);

alter table public.reports add column handled_at timestamptz;
create table public.flags (user_id uuid references public.profiles(id) on delete cascade, kind text check (kind in ('comment','look')), ref bigint, reason text not null default '', created_at timestamptz not null default now(), handled_at timestamptz, primary key (user_id, kind, ref));
create table private.log (id bigint generated always as identity primary key, actor uuid, action text not null, ref text, created_at timestamptz not null default now());
-- Files whose photo is gone. Anyone may delete these, so a withdrawn picture can go at once.
create table private.trash (bucket text, name text, primary key (bucket, name));

-- Member numbers, in the order people joined.
alter table public.profiles add column no bigint;
update public.profiles p set no = q.n from (select id, row_number() over (order by created_at, id) n from public.profiles) q where q.id = p.id;
create sequence public.profiles_no_seq owned by public.profiles.no;
select setval('public.profiles_no_seq', (select coalesce(max(no), 0) + 1 from public.profiles), false);
alter table public.profiles alter column no set default nextval('public.profiles_no_seq'), alter column no set not null;
revoke all on sequence public.profiles_no_seq from anon, authenticated;

do $$ declare t text; begin
  foreach t in array array['team','events','looks','consents','ballots','honours','going','stamps','fotd','collections','collected','flags'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

/* ---------------------------------------------------------------- badges */
insert into private.badge_rules values ('irl-1','featured',1),('irl-win','honours',1),('stamps-3','stamps',3),('fotd','fotd',1);
alter function private.stats(uuid) rename to base_stats;
create function private.stats(u uuid) returns jsonb language sql stable set search_path = '' as $$
  select private.base_stats(u) || jsonb_build_object(
    'featured', (select count(*) from public.looks l join public.events e on e.id = l.event_id where l.wearer = u and l.status = 'approved' and e.status in ('voting','done')),
    'honours', (select count(*) from public.honours h join public.looks l on l.id = h.look_id where l.wearer = u),
    'stamps', (select count(*) from public.stamps where user_id = u),
    'fotd', (select count(*) from public.fotd d join public.fits f on f.id = d.fit_id where f.user_id = u)) $$;

/* ---------------------------------------------------------------- helpers */
create function private.role(u uuid) returns text language sql stable set search_path = '' as $$ select role from public.team where user_id = u $$;
-- Returns the caller if they are on the team at this level, and stops otherwise.
create function private.staff(need text) returns uuid language plpgsql stable set search_path = '' as $$
declare u uuid := private.me(); r text := private.role(u);
begin
  if r is null or (need = 'editor' and r = 'scout') or (need = 'owner' and r <> 'owner') then raise exception 'That is for the Fitcheck team.'; end if;
  return u;
end $$;
create function private.is_editor(u uuid) returns boolean language sql stable set search_path = '' as $$ select coalesce(private.role(u) in ('owner','editor'), false) $$;
create function private.record(u uuid, a text, r text) returns void language sql set search_path = '' as $$ insert into private.log (actor, action, ref) values (u, a, r) $$;
create function private.clean_awards(a text[]) returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(x order by i), '{}') from unnest(array['overall','creative','menswear','womenswear','sneakers','accessories','designer']) with ordinality t(x, i) where x = any (a) $$;

create function private.can_see(l public.looks, u uuid) returns boolean language sql stable set search_path = '' as $$
  select l.status = 'approved' and (l.wearer is null or not private.blocked(u, l.wearer))
    and not exists (select 1 from public.flags where user_id = u and kind = 'look' and ref = l.id) $$;

create function private.event_json(e public.events, u uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', e.id, 'title', e.title, 'city', e.city, 'venue', e.venue, 'organiser', e.organiser, 'about', e.about, 'adults', e.adults, 'starts', e.starts_at, 'status', e.status, 'ends', e.ends_at, 'awards', e.awards,
    'over', e.status = 'voting' and e.ends_at <= now(),
    'cover', case when e.status in ('voting','done') then (select l.image from public.looks l where l.event_id = e.id and private.can_see(l, u) order by exists (select 1 from public.honours where look_id = l.id) desc, l.pick is not null and e.status = 'done' desc, l.id limit 1) end,
    'looks', case when e.status in ('voting','done') then (select count(*) from public.looks l where l.event_id = e.id and private.can_see(l, u)) else 0 end,
    'votes', (select count(*) from public.ballots where event_id = e.id),
    'going', (select count(*) from public.going where event_id = e.id), 'imGoing', exists (select 1 from public.going where event_id = e.id and user_id = u),
    'stamped', exists (select 1 from public.stamps where event_id = e.id and user_id = u),
    'doorOpen', e.status <> 'draft' and now() between e.starts_at - interval '2 hours' and e.starts_at + interval '24 hours',
    -- The people who can see the count do not get a vote.
    'canVote', e.status = 'voting' and e.ends_at > now() and not private.is_editor(u),
    'voted', (select count(*) from public.ballots where event_id = e.id and user_id = u)) $$;

create function private.look_json(l public.looks, u uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', l.id, 'event', l.event_id, 'image', l.image, 'palette', l.palette, 'note', l.note, 'awards', l.awards,
    'wearer', case when l.wearer is not null then private.person(l.wearer) end, 'credit', case when l.scout is not null then private.person(l.scout) end,
    'pick', case when e.status = 'done' then l.pick end,
    'honours', coalesce((select jsonb_agg(jsonb_build_object('award', h.award, 'votes', h.votes) order by h.award <> 'overall', h.award) from public.honours h where h.look_id = l.id), '[]'))
  from public.events e where e.id = l.event_id $$;

-- Points for being featured and for winning. Safe to run twice: points can only be paid once.
create function private.pay_look(l public.looks) returns void language plpgsql set search_path = '' as $$
declare h record;
begin
  if l.wearer is null or l.status <> 'approved' or not exists (select 1 from public.events where id = l.event_id and status in ('voting','done')) then return; end if;
  perform private.award(l.wearer, 'featured', l.event_id::text, 25);
  for h in select award from public.honours where look_id = l.id loop
    if private.award(l.wearer, 'honour', l.event_id || ':' || h.award, 50) then perform private.note(l.wearer, 'honour', null, l.id::text); end if;
  end loop;
  perform private.check_badges(l.wearer);
end $$;

-- Takes a photo out of the app and marks the file for deletion.
create function private.drop_look(l public.looks, s text) returns text language plpgsql set search_path = '' as $$
begin
  update public.looks set status = s, invited = null, wearer = null, pick = null, awards = '{}' where id = l.id;
  delete from public.honours where look_id = l.id;
  delete from public.ballots where look_id = l.id;
  delete from public.notes where kind in ('look-tag','look-live','honour') and ref = l.id::text;
  insert into private.trash values ('events', l.image) on conflict do nothing;
  return l.image;
end $$;
create function private.withdraw(l public.looks) returns text language plpgsql set search_path = '' as $$
begin
  update public.consents set withdrawn_at = now(), commercial = false where look_id = l.id;
  perform private.record(null, 'consent withdrawn', 'look ' || l.id);
  return private.drop_look(l, 'removed');
end $$;

/* ---------------------------------------------------------------- photo storage */
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('events', 'events', true, 5242880, array['image/jpeg']) on conflict (id) do nothing;
-- Used by the storage rules below, which run as the person asking.
create function public.can_shoot() returns boolean language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.team where user_id = auth.uid()) $$;
create function public.can_clean(p_bucket text, p_name text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.trash where bucket = p_bucket and name = p_name)
    or (p_bucket = 'events' and split_part(p_name, '/', 1) = auth.uid()::text and not exists (select 1 from public.looks where image = p_name)) $$;
create policy "fitcheck irl: team adds to own folder" on storage.objects for insert to authenticated with check (bucket_id = 'events' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.can_shoot()));
create policy "fitcheck irl: see leftovers" on storage.objects for select to anon, authenticated using (bucket_id in ('events','fits') and public.can_clean(bucket_id, name));
create policy "fitcheck irl: delete leftovers" on storage.objects for delete to anon, authenticated using (bucket_id in ('events','fits') and public.can_clean(bucket_id, name));

/* ---------------------------------------------------------------- everyone */
create or replace function public.whoami() returns jsonb language sql stable security definer set search_path = '' as $$
  select private.person(p) || jsonb_build_object('bio', p.bio, 'style', p.style, 'role', private.role(p.id), 'unseen', (select count(*) from public.notes where user_id = p.id and not seen)) from public.profiles p where p.id = auth.uid() $$;

-- Fit of the Day. An editor can choose it; otherwise it is the best received recent photo from someone
-- who has not had it in the last two weeks.
create function private.pick_fotd() returns void language plpgsql set search_path = '' as $$
declare d date := (now() at time zone 'utc')::date; f public.fits;
begin
  if exists (select 1 from public.fotd where day = d) then return; end if;
  select x.* into f from public.fits x join public.profiles p on p.id = x.user_id
    where x.created_at > now() - interval '3 days' and cardinality(x.images) > 0 and not p.sample
      and not exists (select 1 from public.reports where fit_id = x.id and handled_at is null)
      and exists (select 1 from public.props where fit_id = x.id and user_id <> x.user_id)
      and not exists (select 1 from public.fotd o join public.fits g on g.id = o.fit_id where g.user_id = x.user_id and o.day > d - 14)
    order by (select count(*) from public.props where fit_id = x.id and user_id <> x.user_id) + 2 * (select count(*) from public.saves where fit_id = x.id and user_id <> x.user_id) desc, x.id limit 1;
  if f.id is null then return; end if;
  insert into public.fotd (day, fit_id) values (d, f.id) on conflict do nothing;
  if found then perform private.note(f.user_id, 'fotd', null, f.id::text); perform private.check_badges(f.user_id); end if;
end $$;
create function public.front() returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me();
begin
  perform private.pick_fotd();
  return jsonb_build_object(
    'fotd', (select private.fit_json(f, u) from public.fotd d join public.fits f on f.id = d.fit_id where d.day = (now() at time zone 'utc')::date and not private.hidden(u, f)),
    'event', (select private.event_json(e, u) from public.events e where e.status = 'voting' or (e.status = 'listed' and e.starts_at > now() - interval '24 hours') or (e.status = 'done' and e.ends_at > now() - interval '7 days')
      order by case when e.status = 'voting' and e.ends_at > now() then 0 when e.status = 'done' then 1 else 2 end, case when e.status = 'listed' then e.starts_at end, e.ends_at desc limit 1));
end $$;
create function public.set_fotd(p_fit bigint) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.staff('editor'); f public.fits := private.see_fit(p_fit, u);
begin
  if cardinality(f.images) = 0 then raise exception 'Fit of the Day needs a photo.'; end if;
  insert into public.fotd values ((now() at time zone 'utc')::date, f.id, u) on conflict (day) do update set fit_id = excluded.fit_id, picked_by = excluded.picked_by;
  perform private.record(u, 'fit of the day', 'fit ' || f.id);
  perform private.note(f.user_id, 'fotd', null, f.id::text); perform private.check_badges(f.user_id);
end $$;

-- What people reacted to this week. At most two per person, and follower counts are not used.
create function public.trending() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.me(); ids bigint[];
begin
  select array_agg(id order by s desc, id desc) into ids from (select id, s from (
    select x.id, x.s, row_number() over (partition by x.user_id order by x.s desc, x.id desc) rn from (
      select f.id, f.user_id, ((select count(*) from public.props where fit_id = f.id and user_id <> f.user_id) + 2 * (select count(distinct user_id) from public.comments where fit_id = f.id and user_id <> f.user_id)
        + 2 * (select count(*) from public.saves where fit_id = f.id and user_id <> f.user_id)) / power(extract(epoch from now() - f.created_at) / 86400 + 2, 1.2) s
      from public.fits f where f.created_at > now() - interval '7 days' and not private.hidden(u, f)) x where x.s > 0) y where rn <= 2 order by s desc, id desc limit 40) z;
  return jsonb_build_object('more', false, 'fits', coalesce((select jsonb_agg(private.fit_json(f, u) order by array_position(ids, f.id)) from public.fits f where f.id = any (ids)), '[]'));
end $$;

/* ---------------------------------------------------------------- events */
create function public.irl() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.me();
begin
  return jsonb_build_object(
    'live', coalesce((select jsonb_agg(private.event_json(e, u) order by e.ends_at) from public.events e where e.status = 'voting'), '[]'),
    'next', coalesce((select jsonb_agg(private.event_json(e, u) order by e.starts_at) from public.events e where e.status = 'listed'), '[]'),
    'past', coalesce((select jsonb_agg(private.event_json(e, u) order by e.starts_at desc) from (select * from public.events where status = 'done' order by starts_at desc limit 40) e), '[]'));
end $$;
create function private.see_event(e_id bigint, u uuid) returns public.events language plpgsql stable set search_path = '' as $$
declare e public.events;
begin
  select * into e from public.events where id = e_id;
  if e.id is null or (e.status = 'draft' and private.role(u) is null) then raise exception 'That event is not here.'; end if;
  return e;
end $$;
create function public.get_event(p_id bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.me(); e public.events := private.see_event(p_id, u);
begin
  return jsonb_build_object('event', private.event_json(e, u),
    -- Everyone gets their own order, so nobody wins for being first.
    'looks', case when e.status in ('voting','done') then coalesce((select jsonb_agg(private.look_json(l, u) order by (select min(case award when 'overall' then 0 else 1 end) from public.honours where look_id = l.id) nulls last, e.status = 'done' and l.pick is not null desc, md5(u::text || l.id)) from public.looks l where l.event_id = e.id and private.can_see(l, u)), '[]') else '[]' end);
end $$;
create function public.set_going(p_event bigint, p_on boolean) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); e public.events := private.see_event(p_event, u);
begin
  if not p_on then delete from public.going where event_id = e.id and user_id = u; return; end if;
  if e.status <> 'listed' then raise exception 'That event has already happened.'; end if;
  insert into public.going values (e.id, u) on conflict do nothing;
end $$;
create function public.check_in(p_event bigint, p_code text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); e public.events := private.see_event(p_event, u);
begin
  if now() < e.starts_at - interval '2 hours' then raise exception 'Check-in opens two hours before the start.'; end if;
  if now() > e.starts_at + interval '24 hours' then raise exception 'Check-in for this one has closed.'; end if;
  if upper(private.clean(p_code, 20)) <> e.door_code then raise exception 'That is not tonight’s code. Ask the Fitcheck team at the event.'; end if;
  insert into public.stamps values (e.id, u) on conflict do nothing;
  if found then perform private.award(u, 'stamp', e.id::text, 20); end if;
  return private.check_badges(u);
end $$;

-- Blind on purpose: no names, no counts, and a different order for each voter.
create function public.ballot(p_event bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.me(); e public.events := private.see_event(p_event, u);
begin
  return jsonb_build_object('event', private.event_json(e, u),
    'looks', case when e.status = 'voting' then coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'image', l.image, 'palette', l.palette, 'awards', l.awards, 'yours', u in (l.wearer, l.invited, l.scout) is true) order by md5(l.id || u::text)) from public.looks l where l.event_id = e.id and private.can_see(l, u)), '[]') else '[]' end,
    'mine', coalesce((select jsonb_object_agg(award, look_id) from public.ballots where event_id = e.id and user_id = u), '{}'));
end $$;
create function public.cast_vote(p_look bigint, p_award text) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); l public.looks; e public.events;
begin
  select * into l from public.looks where id = p_look;
  if l.id is null or not private.can_see(l, u) then raise exception 'That look is not here any more.'; end if;
  select * into e from public.events where id = l.event_id for share;
  if e.status <> 'voting' or e.ends_at <= now() then raise exception 'Voting has closed for this event.'; end if;
  if private.is_editor(u) then raise exception 'You can see the count, so you can’t vote.'; end if;
  if u in (l.wearer, l.invited) then raise exception 'You can’t vote for yourself.'; end if;
  if u = l.scout then raise exception 'You took this one, so you can’t vote for it.'; end if;
  if not p_award = any (l.awards) or not p_award = any (e.awards) then raise exception 'That look isn’t up for this award.'; end if;
  insert into public.ballots values (e.id, p_award, u, l.id) on conflict do nothing;
  if not found then raise exception 'You’ve already voted for this award.'; end if;
end $$;

create function public.get_look(p_id bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.me(); l public.looks; e public.events; yours boolean;
begin
  select * into l from public.looks where id = p_id;
  select * into e from public.events where id = l.event_id;
  yours := coalesce(u in (l.wearer, l.invited), false) and l.status in ('pending','approved');
  if l.id is null or not (yours or (private.can_see(l, u) and e.status in ('voting','done'))) then raise exception 'That look is not here any more.'; end if;
  return private.look_json(l, u) || jsonb_build_object('title', e.title, 'city', e.city, 'published', l.status = 'approved' and e.status in ('voting','done'), 'yours', yours, 'asked', yours and l.wearer is null,
    'commercial', case when yours then (select commercial from public.consents where look_id = l.id) end);
end $$;
-- The person in the photo agrees to have their name on it.
create function private.accept_look(l public.looks, u uuid) returns void language plpgsql set search_path = '' as $$
begin
  update public.looks set wearer = u, invited = u where id = l.id returning * into l;
  -- Being photographed there is proof of being there.
  insert into public.stamps values (l.event_id, u) on conflict do nothing;
  perform private.pay_look(l);
end $$;
create function private.my_look(p bigint, u uuid) returns public.looks language plpgsql set search_path = '' as $$
declare l public.looks;
begin
  select * into l from public.looks where id = p and u in (wearer, invited) and status in ('pending','approved') for update;
  if l.id is null then raise exception 'That look is not yours to change.'; end if;
  return l;
end $$;
create function public.accept_look(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); begin perform private.accept_look(private.my_look(p_id, u), u); end $$;
create function public.set_commercial(p_id bigint, p_on boolean) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); l public.looks := private.my_look(p_id, u);
begin
  update public.consents set commercial = coalesce(p_on, false) where look_id = l.id;
  perform private.record(u, case when p_on then 'commercial use allowed' else 'commercial use refused' end, 'look ' || l.id);
end $$;
create function public.withdraw_look(p_id bigint) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); begin return private.withdraw(private.my_look(p_id, u)); end $$;
-- Used just before an account is deleted.
create function public.withdraw_mine() returns text[] language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); l public.looks; out text[] := '{}';
begin
  for l in select * from public.looks where u in (wearer, invited) and status in ('pending','approved') for update loop out := out || private.withdraw(l); end loop;
  return out;
end $$;

-- The code a scout sends to the person they photographed. It works without an account, because
-- taking your picture down should not mean signing up first.
create function private.coded(p text) returns public.looks language plpgsql stable set search_path = '' as $$
declare l public.looks;
begin
  select k.* into l from public.looks k join public.consents c on c.look_id = k.id where c.code = upper(regexp_replace(coalesce(p, ''), '\s', '', 'g')) and k.status in ('pending','approved');
  if l.id is null then raise exception 'No photo has that code. It may already be gone.'; end if;
  return l;
end $$;
create function public.photo_by_code(p_code text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare l public.looks := private.coded(p_code);
begin return (select jsonb_build_object('id', l.id, 'image', l.image, 'title', e.title, 'city', e.city, 'taken', l.wearer is not null and l.wearer is distinct from auth.uid()) from public.events e where e.id = l.event_id); end $$;
create function public.remove_by_code(p_code text) returns text language plpgsql security definer set search_path = '' as $$
begin return private.withdraw(private.coded(p_code)); end $$;
create function public.claim_by_code(p_code text) returns bigint language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); l public.looks := private.coded(p_code);
begin
  perform 1 from public.looks where id = l.id for update;
  if (select wearer from public.looks where id = l.id) is distinct from u and (select wearer from public.looks where id = l.id) is not null then raise exception 'Someone has already claimed that photo.'; end if;
  perform private.accept_look(l, u);
  return l.id;
end $$;

create function public.flag(p_kind text, p_ref bigint, p_reason text default '') returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me();
begin
  if p_kind = 'comment' and not exists (select 1 from public.comments where id = p_ref) or p_kind = 'look' and not exists (select 1 from public.looks where id = p_ref) or p_kind not in ('comment','look') then raise exception 'That is already gone.'; end if;
  insert into public.flags (user_id, kind, ref, reason) values (u, p_kind, p_ref, private.clean(p_reason, 200)) on conflict do nothing;
end $$;

-- Which events you went to is only shown to you. Other people see the ones you were featured at.
create function public.passport(p_username text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.me(); t uuid := private.see_user(p_username, u); p public.profiles; s jsonb;
begin
  if private.blocked(u, t) then raise exception 'Unblock them first.'; end if;
  select * into p from public.profiles where id = t; s := private.stats(t);
  return jsonb_build_object('user', private.person(p), 'no', p.no, 'since', p.created_at, 'mine', t = u,
    'attended', case when t = u then s->'stamps' else (select to_jsonb(count(*)) from public.stamps x join public.events e on e.id = x.event_id where x.user_id = t and e.starts_at < now() - interval '24 hours') end,
    'featured', s->'featured', 'wins', s->'wins', 'honours', s->'honours', 'fotd', s->'fotd', 'briefs', s->'briefs',
    'stamps', coalesce((select jsonb_agg(jsonb_build_object('event', e.id, 'title', e.title, 'city', e.city, 'date', e.starts_at, 'look', l.id, 'awards', coalesce((select jsonb_agg(award) from public.honours where look_id = l.id), '[]')) order by e.starts_at desc)
      from public.events e left join lateral (select id from public.looks where event_id = e.id and wearer = t and status = 'approved' and e.status in ('voting','done') order by exists (select 1 from public.honours where look_id = looks.id) desc, id limit 1) l on true
      where l.id is not null or (t = u and exists (select 1 from public.stamps where event_id = e.id and user_id = t))), '[]'));
end $$;

/* ---------------------------------------------------------------- collections */
create function private.collection_json(c public.collections, u uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', c.id, 'name', c.name, 'open', c.open, 'mine', c.user_id = u, 'user', private.person(c.user_id),
    'count', (select count(*) from public.collected k join public.fits f on f.id = k.fit_id where k.collection_id = c.id and not private.hidden(u, f)),
    'covers', coalesce((select jsonb_agg(private.fit_json(f, u) order by k.created_at desc) from (select * from public.collected where collection_id = c.id order by created_at desc limit 8) k join public.fits f on f.id = k.fit_id where not private.hidden(u, f)), '[]')) $$;
create function private.my_collection(p bigint, u uuid) returns bigint language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from public.collections where id = p and user_id = u) then raise exception 'That collection is not here.'; end if;
  return p;
end $$;
create function public.collections_of(p_username text, p_fit bigint default null) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.me(); t uuid := private.see_user(p_username, u);
begin
  if private.blocked(u, t) then return '[]'; end if;
  return coalesce((select jsonb_agg(private.collection_json(c, u) || jsonb_build_object('has', exists (select 1 from public.collected where collection_id = c.id and fit_id = p_fit)) order by c.id desc) from public.collections c where c.user_id = t and (c.open or t = u)), '[]');
end $$;
create function public.get_collection(p_id bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.me(); c public.collections;
begin
  select * into c from public.collections where id = p_id;
  if c.id is null or not (c.open or c.user_id = u) or private.blocked(u, c.user_id) then raise exception 'That collection is not here.'; end if;
  return private.collection_json(c, u) || jsonb_build_object('fits', coalesce((select jsonb_agg(private.fit_json(f, u) order by k.created_at desc) from public.collected k join public.fits f on f.id = k.fit_id where k.collection_id = c.id and not private.hidden(u, f)), '[]'));
end $$;
create function public.save_collection(p_id bigint, p_name text, p_open boolean) returns bigint language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); n text := private.clean(p_name, 40); r bigint;
begin
  if n = '' then raise exception 'Give it a name first.'; end if;
  if p_id is not null then update public.collections set name = n, open = coalesce(p_open, false) where id = private.my_collection(p_id, u); return p_id; end if;
  if (select count(*) from public.collections where user_id = u) >= 50 then raise exception 'That is 50 collections. Delete one first.'; end if;
  insert into public.collections (user_id, name, open) values (u, n, coalesce(p_open, false)) returning id into r;
  return r;
end $$;
create function public.delete_collection(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); begin delete from public.collections where id = private.my_collection(p_id, u); end $$;
create function public.set_collected(p_collection bigint, p_fit bigint, p_on boolean) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); c bigint := private.my_collection(p_collection, u); f public.fits;
begin
  if not p_on then delete from public.collected where collection_id = c and fit_id = p_fit; return; end if;
  f := private.see_fit(p_fit, u);
  if (select count(*) from public.collected where collection_id = c) >= 200 then raise exception 'That collection is full at 200 fits.'; end if;
  insert into public.collected (collection_id, fit_id) values (c, f.id) on conflict do nothing;
end $$;

/* ---------------------------------------------------------------- the desk (team only) */
create function private.desk_look(l public.looks, u uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', l.id, 'event', l.event_id, 'image', l.image, 'palette', l.palette, 'note', l.note, 'awards', l.awards, 'status', l.status, 'pick', l.pick, 'created', l.created_at,
    'credit', case when l.scout is not null then private.person(l.scout) end, 'invited', case when l.invited is not null then private.person(l.invited) end, 'named', l.wearer is not null,
    'consent', (select jsonb_build_object('commercial', c.commercial, 'at', c.recorded_at) || case when l.scout = u or private.is_editor(u) then jsonb_build_object('code', c.code) else '{}' end from public.consents c where c.look_id = l.id),
    'votes', case when private.is_editor(u) then coalesce((select jsonb_object_agg(award, n) from (select award, count(*) n from public.ballots where look_id = l.id group by award) q), '{}') end) $$;
create function private.open_reports() returns table (kind text, ref bigint, n bigint, reasons jsonb, since timestamptz) language sql stable set search_path = '' as $$
  select kind, ref, count(*), jsonb_agg(distinct reason) filter (where reason <> ''), min(created_at) from (
    select 'fit' kind, fit_id ref, reason, created_at from public.reports where handled_at is null union all select f.kind, f.ref, f.reason, f.created_at from public.flags f where handled_at is null
      and (f.kind = 'comment' and exists (select 1 from public.comments where id = f.ref) or f.kind = 'look' and exists (select 1 from public.looks where id = f.ref and status in ('pending','approved')))) q group by 1, 2 $$;

create function public.desk() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.staff('scout'); ed boolean := private.is_editor(u);
begin
  return jsonb_build_object('role', private.role(u),
    'events', coalesce((select jsonb_agg(private.event_json(e, u) || jsonb_build_object('waiting', (select count(*) from public.looks where event_id = e.id and status = 'pending' and (ed or scout = u)), 'approved', (select count(*) from public.looks where event_id = e.id and status = 'approved')) order by e.starts_at desc) from (select * from public.events order by starts_at desc limit 60) e), '[]'),
    'reports', case when ed then coalesce((select jsonb_agg(jsonb_build_object('kind', r.kind, 'ref', r.ref, 'count', r.n, 'reasons', coalesce(r.reasons, '[]'), 'since', r.since,
        'fit', case r.kind when 'fit' then (select private.fit_json(f, u) from public.fits f where f.id = r.ref) end,
        'comment', case r.kind when 'comment' then (select jsonb_build_object('body', c.body, 'user', private.person(c.user_id), 'fit', c.fit_id) from public.comments c where c.id = r.ref) end,
        'look', case r.kind when 'look' then (select private.look_json(l, u) from public.looks l where l.id = r.ref) end) order by r.n desc, r.since) from private.open_reports() r), '[]') else '[]' end,
    'team', coalesce((select jsonb_agg(private.person(t.user_id) || jsonb_build_object('role', t.role, 'shots', (select count(*) from public.looks where scout = t.user_id and status = 'approved')) order by t.created_at) from public.team t), '[]'),
    -- Files that should be gone but are still in storage. The desk deletes them when it opens.
    'trash', case when ed then coalesce((select jsonb_agg(jsonb_build_object('bucket', t.bucket, 'name', t.name)) from (select * from private.trash x where exists (select 1 from storage.objects where bucket_id = x.bucket and name = x.name) limit 200) t), '[]') else '[]' end);
end $$;
create function public.desk_event(p_id bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.staff('scout'); e public.events := private.see_event(p_id, u);
begin
  return jsonb_build_object('event', private.event_json(e, u), 'door', e.door_code, 'role', private.role(u),
    'looks', coalesce((select jsonb_agg(private.desk_look(l, u) order by l.status <> 'pending', l.id desc) from public.looks l where l.event_id = e.id and l.status in ('pending','approved') and (private.is_editor(u) or l.scout = u)), '[]'));
end $$;
create function public.save_event(p_id bigint, p_title text, p_city text, p_venue text, p_organiser text, p_about text, p_adults boolean, p_starts timestamptz, p_awards text[]) returns bigint language plpgsql security definer set search_path = '' as $$
declare u uuid := private.staff('editor'); t text := private.clean(p_title, 60); a text[] := private.clean_awards(p_awards); r bigint; e public.events;
begin
  if t = '' then raise exception 'Give the event a name.'; end if;
  if p_starts is null then raise exception 'Add the date and time.'; end if;
  if cardinality(a) = 0 then raise exception 'Pick at least one award.'; end if;
  if p_id is null then
    insert into public.events (title, city, venue, organiser, about, adults, starts_at, awards, created_by) values (t, private.clean(p_city, 40), private.clean(p_venue, 60), private.clean(p_organiser, 60), private.clean(p_about, 600), coalesce(p_adults, true), p_starts, a, u) returning id into r;
  else
    select * into e from public.events where id = p_id for update;
    if e.id is null then raise exception 'That event is not here.'; end if;
    if e.status in ('voting','done') and e.awards <> a then raise exception 'Awards can’t change once voting has opened.'; end if;
    update public.events set title = t, city = private.clean(p_city, 40), venue = private.clean(p_venue, 60), organiser = private.clean(p_organiser, 60), about = private.clean(p_about, 600), adults = coalesce(p_adults, true), starts_at = p_starts, awards = a where id = p_id returning id into r;
    update public.looks set awards = private.clean_awards(array(select unnest(awards) intersect select unnest(a))) where event_id = r;
  end if;
  perform private.record(u, 'event saved', 'event ' || r);
  return r;
end $$;
-- draft -> listed -> voting -> done, one way. Results need an editor to confirm them after the clock runs out.
create function public.advance_event(p_id bigint, p_hours int default 48) returns text language plpgsql security definer set search_path = '' as $$
declare u uuid := private.staff('editor'); e public.events; l public.looks; to_ text; a text;
begin
  select * into e from public.events where id = p_id for update;
  if e.id is null then raise exception 'That event is not here.'; end if;
  to_ := case e.status when 'draft' then 'listed' when 'listed' then 'voting' when 'voting' then 'done' end;
  if to_ is null then raise exception 'That event is finished.'; end if;
  if to_ = 'voting' then
    if e.starts_at > now() then raise exception 'The event has not started yet.'; end if;
    if (select count(*) from public.looks where event_id = e.id and status = 'approved') < 2 then raise exception 'Approve at least two photos first.'; end if;
    update public.events set status = to_, ends_at = now() + make_interval(hours => least(greatest(coalesce(p_hours, 48), 12), 168)) where id = e.id;
    for l in select * from public.looks where event_id = e.id and status = 'approved' loop
      if l.invited is not null then perform private.note(l.invited, 'look-live', null, l.id::text); end if;
      perform private.pay_look(l);
    end loop;
    insert into public.notes (user_id, kind, ref) select user_id, 'event-live', e.id::text from public.going where event_id = e.id;
  elsif to_ = 'done' then
    if e.ends_at > now() then raise exception 'Voting is still open.'; end if;
    foreach a in array e.awards loop
      insert into public.honours (event_id, award, look_id, votes)
        select e.id, a, look_id, n from (select b.look_id, count(*) n, rank() over (order by count(*) desc) r from public.ballots b join public.looks k on k.id = b.look_id and k.status = 'approved' where b.event_id = e.id and b.award = a group by b.look_id) q where r = 1;
    end loop;
    insert into public.honours (event_id, award, look_id) select e.id, 'editorial', id from public.looks where event_id = e.id and pick is not null and status = 'approved';
    update public.events set status = to_ where id = e.id;
    for l in select * from public.looks where event_id = e.id and status = 'approved' loop perform private.pay_look(l); end loop;
    insert into public.notes (user_id, kind, ref) select distinct user_id, 'event-done', e.id::text from public.ballots where event_id = e.id;
  else update public.events set status = to_ where id = e.id; end if;
  perform private.record(u, 'event ' || to_, 'event ' || e.id);
  return to_;
end $$;
create function public.delete_event(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.staff('editor');
begin
  if exists (select 1 from public.events where id = p_id and status in ('voting','done')) then raise exception 'This event has been published. Remove photos one by one instead.'; end if;
  insert into private.trash select 'events', image from public.looks where event_id = p_id on conflict do nothing;
  delete from public.events where id = p_id;
  perform private.record(u, 'event deleted', 'event ' || p_id);
end $$;

-- Up to 50 photos at a time. Nothing gets in without a recorded yes from an adult.
create function public.submit_looks(p_event bigint, p_looks jsonb) returns int language plpgsql security definer set search_path = '' as $$
declare u uuid := private.staff('scout'); e public.events := private.see_event(p_event, u); x jsonb; w uuid; lid bigint; n int := 0; img text;
begin
  if e.status = 'done' then raise exception 'That event is finished.'; end if;
  if e.starts_at > now() + interval '2 hours' then raise exception 'The event has not started yet.'; end if;
  if jsonb_typeof(p_looks) is distinct from 'array' or jsonb_array_length(p_looks) not between 1 and 50 then raise exception 'Send between 1 and 50 photos.'; end if;
  for x in select * from jsonb_array_elements(p_looks) loop
    if (x->>'yes') is distinct from 'true' or (x->>'adult') is distinct from 'true' then raise exception 'Every photo needs a yes from the person in it, and they must be 18 or older.'; end if;
    img := x->>'image';
    if img is null or img !~ ('^' || u::text || '/[a-z0-9-]{8,60}\.jpg$') or not exists (select 1 from storage.objects where bucket_id = 'events' and name = img) then raise exception 'Upload those pictures again.'; end if;
    w := null;
    if private.clean(x->>'who', 30) <> '' then
      select id into w from public.profiles where username = lower(ltrim(private.clean(x->>'who', 30), '@'));
      if w is null then raise exception 'Nobody here goes by %. Check the spelling or leave it empty.', private.clean(x->>'who', 30); end if;
    end if;
    insert into public.looks (event_id, image, palette, note, scout, invited) values (e.id, img, coalesce((select array_agg(c) from (select c from jsonb_array_elements_text(case when jsonb_typeof(x->'palette') = 'array' then x->'palette' else '[]' end) c where c ~ '^#[0-9a-fA-F]{6}$' limit 5) q), '{}'), private.clean(x->>'note', 140), u, w) returning id into lid;
    insert into public.consents (look_id, featured, adult, commercial, recorded_by) values (lid, true, true, coalesce((x->>'commercial') = 'true', false), u);
    if w is not null then perform private.note(w, 'look-tag', u, lid::text); end if;
    n := n + 1;
  end loop;
  return n;
end $$;
create function public.review_looks(p_ids bigint[], p_ok boolean, p_awards text[] default null) returns text[] language plpgsql security definer set search_path = '' as $$
declare u uuid := private.staff('editor'); l public.looks; e public.events; out text[] := '{}';
begin
  for l in select * from public.looks where id = any (p_ids) and status in ('pending','approved') order by id for update loop
    select * into e from public.events where id = l.event_id;
    if p_ok then
      if e.status = 'done' then raise exception 'That event is finished.'; end if;
      if not exists (select 1 from public.consents where look_id = l.id and withdrawn_at is null) then raise exception 'One of those has no permission on record.'; end if;
      update public.looks set status = 'approved', awards = private.clean_awards(case when p_awards is null then e.awards else array(select unnest(p_awards) intersect select unnest(e.awards)) end) where id = l.id returning * into l;
      if e.status = 'voting' then perform private.pay_look(l); end if;
    else out := out || private.drop_look(l, 'rejected'); end if;
    perform private.record(u, case when p_ok then 'photo approved' else 'photo turned down' end, 'look ' || l.id);
  end loop;
  return out;
end $$;
-- The editors' own choice, separate from the vote. One per event; it needs a reason.
create function public.set_pick(p_look bigint, p_why text) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.staff('editor'); l public.looks; why text := private.clean(p_why, 200);
begin
  select * into l from public.looks where id = p_look and status = 'approved';
  if l.id is null then raise exception 'Approve that photo first.'; end if;
  if (select status from public.events where id = l.event_id) = 'done' then raise exception 'That event is finished.'; end if;
  if why = '' then raise exception 'Say why it’s the pick. People will read it.'; end if;
  update public.looks set pick = null where event_id = l.event_id and pick is not null;
  update public.looks set pick = why where id = l.id;
  perform private.record(u, 'editorial pick', 'look ' || l.id);
end $$;

create function public.resolve_report(p_kind text, p_ref bigint, p_remove boolean) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.staff('editor'); f public.fits; l public.looks; out jsonb := '[]';
begin
  if p_kind = 'fit' then
    update public.reports set handled_at = now() where fit_id = p_ref and handled_at is null;
    if p_remove then
      delete from public.fits where id = p_ref returning * into f;
      insert into private.trash select 'fits', i from unnest(f.images) i on conflict do nothing;
      select coalesce(jsonb_agg(jsonb_build_object('bucket', 'fits', 'name', i)), '[]') into out from unnest(f.images) i;
    end if;
  elsif p_kind in ('comment','look') then
    update public.flags set handled_at = now() where kind = p_kind and ref = p_ref and handled_at is null;
    if p_remove and p_kind = 'comment' then delete from public.comments where id = p_ref;
    elsif p_remove then
      select * into l from public.looks where id = p_ref and status in ('pending','approved') for update;
      if l.id is not null then out := jsonb_build_array(jsonb_build_object('bucket', 'events', 'name', private.drop_look(l, 'removed'))); end if;
    end if;
  else raise exception 'That is not a report.'; end if;
  perform private.record(u, case when p_remove then 'report upheld' else 'report dismissed' end, p_kind || ' ' || p_ref);
  return out;
end $$;
create function public.set_role(p_username text, p_role text) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.staff('owner'); t uuid := private.see_user(p_username, u);
begin
  if t = u then raise exception 'You can’t change your own role.'; end if;
  if p_role is null then delete from public.team where user_id = t;
  elsif p_role in ('editor','scout','owner') then insert into public.team (user_id, role) values (t, p_role) on conflict (user_id) do update set role = excluded.role;
  else raise exception 'That is not a role.'; end if;
  perform private.record(u, 'role: ' || coalesce(p_role, 'none'), t::text);
end $$;

/* ---------------------------------------------------------------- who can call what */
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('can_shoot','can_clean','front','set_fotd','trending','irl','get_event','set_going','check_in','ballot','cast_vote','get_look','accept_look','set_commercial','withdraw_look','withdraw_mine','photo_by_code','remove_by_code','claim_by_code','flag','passport',
    'collections_of','get_collection','save_collection','delete_collection','set_collected','desk','desk_event','save_event','advance_event','delete_event','submit_looks','review_looks','set_pick','resolve_report','set_role') loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
-- Open to people without an account: finding and removing your own photo with its code.
grant execute on function public.photo_by_code(text), public.remove_by_code(text), public.can_clean(text, text) to anon;
notify pgrst, 'reload schema';
