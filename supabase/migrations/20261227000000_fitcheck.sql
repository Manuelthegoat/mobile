-- Fitcheck: the whole backend.
-- Tables are closed to the outside (RLS on, no policies). The app only talks to the functions
-- in the last section, so sealed scores, payouts and blocking cannot be bypassed from a phone.

create schema if not exists private;

/* ---------------------------------------------------------------- tables */
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_.]{3,20}$'),
  name text not null check (char_length(name) between 1 and 40),
  bio text not null default '' check (char_length(bio) <= 160),
  style text[] not null default '{}', avatar text,
  sample boolean not null default false, created_at timestamptz not null default now());
create table public.fits (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  caption text not null default '', images text[] not null default '{}', sketch jsonb,
  palette text[] not null default '{}', tags text[] not null default '{}',
  pieces jsonb not null default '[]', brief int, currency text not null default 'USD',
  day date not null, created_at timestamptz not null default now(),
  check (cardinality(images) > 0 or sketch is not null));
create index on public.fits (user_id, created_at desc);
create index on public.fits (created_at desc);
create index on public.fits using gin (tags);
create table public.props (fit_id bigint references public.fits(id) on delete cascade, user_id uuid references public.profiles(id) on delete cascade, created_at timestamptz not null default now(), primary key (fit_id, user_id));
create index on public.props (user_id);
create table public.saves (user_id uuid references public.profiles(id) on delete cascade, fit_id bigint references public.fits(id) on delete cascade, created_at timestamptz not null default now(), primary key (user_id, fit_id));
create index on public.saves (fit_id);
create table public.follows (user_id uuid references public.profiles(id) on delete cascade, target uuid references public.profiles(id) on delete cascade, created_at timestamptz not null default now(), primary key (user_id, target), check (user_id <> target));
create index on public.follows (target);
create table public.comments (id bigint generated always as identity primary key, fit_id bigint not null references public.fits(id) on delete cascade, user_id uuid not null references public.profiles(id) on delete cascade, body text not null check (char_length(body) between 1 and 300), created_at timestamptz not null default now());
create index on public.comments (fit_id);
create index on public.comments (user_id, created_at);
create table public.battles (
  id bigint generated always as identity primary key,
  red_user uuid not null references public.profiles(id) on delete cascade, red_fit bigint not null references public.fits(id) on delete cascade,
  blue_user uuid references public.profiles(id) on delete cascade, blue_fit bigint references public.fits(id) on delete cascade,
  target uuid references public.profiles(id) on delete cascade, theme text not null,
  status text not null check (status in ('open','pending','live','done','declined','expired')),
  winner text check (winner in ('red','blue','draw')), created_at timestamptz not null default now(), ends_at timestamptz,
  check (red_user <> blue_user));
create index on public.battles (status, ends_at);
create index on public.battles (red_user);
create index on public.battles (blue_user);
create index on public.battles (red_fit);
create index on public.battles (blue_fit);
create table public.votes (battle_id bigint references public.battles(id) on delete cascade, user_id uuid references public.profiles(id) on delete cascade, side text not null check (side in ('red','blue')), reason text check (reason in ('colour','layers','shape','detail','original')), created_at timestamptz not null default now(), primary key (battle_id, user_id));
create index on public.votes (user_id, created_at);
-- One row per award. The key means nothing can ever be paid twice.
create table public.points (user_id uuid references public.profiles(id) on delete cascade, kind text, ref text, amount int not null, created_at timestamptz not null default now(), primary key (user_id, kind, ref));
create index on public.points (created_at);
create table public.badges (user_id uuid references public.profiles(id) on delete cascade, code text, created_at timestamptz not null default now(), primary key (user_id, code));
create table public.notes (id bigint generated always as identity primary key, user_id uuid not null references public.profiles(id) on delete cascade, actor uuid references public.profiles(id) on delete cascade, kind text not null, ref text, seen boolean not null default false, created_at timestamptz not null default now());
create index on public.notes (user_id, seen);
create table public.reports (user_id uuid references public.profiles(id) on delete cascade, fit_id bigint references public.fits(id) on delete cascade, reason text not null default '', created_at timestamptz not null default now(), primary key (user_id, fit_id));
create table public.blocks (user_id uuid references public.profiles(id) on delete cascade, target uuid references public.profiles(id) on delete cascade, created_at timestamptz not null default now(), primary key (user_id, target), check (user_id <> target));
create index on public.blocks (target);

create table private.badge_rules (code text primary key, stat text not null, need int not null);
insert into private.badge_rules values ('first-fit','fits',1),('streak-3','bestStreak',3),('streak-7','bestStreak',7),('streak-30','bestStreak',30),('brief-5','briefs',5),('votes-25','votes',25),
  ('win-1','wins',1),('win-5','wins',5),('sweep','sweeps',1),('ring','walkins',1),('thrift-5','thrifted',5),('made-1','handmade',1),('styles-6','styles',6),('comments-10','commented',10);

do $$ declare t text; begin
  foreach t in array array['profiles','fits','props','saves','follows','comments','battles','votes','points','badges','notes','reports','blocks'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

/* ---------------------------------------------------------------- helpers (not reachable from the app) */
create function private.me() returns uuid language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from public.profiles where id = auth.uid()) then raise exception 'Log in to do that.'; end if;
  return auth.uid();
end $$;

create function private.clean(t text, n int) returns text language sql immutable set search_path = '' as $$ select left(btrim(regexp_replace(coalesce(t,''), '\s+', ' ', 'g')), n) $$;
create function private.clean_style(s text[]) returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(x), '{}') from (select distinct x from unnest(s) x where x in ('streetwear','vintage','minimal','techwear','workwear','y2k','gorpcore','prep','punk','sporty','tailored','avantgarde') limit 3) q $$;
-- Phones send their own calendar day. More than a day from UTC is not a real time zone.
create function private.local_day(d date) returns date language sql stable set search_path = '' as $$
  select case when d is not null and abs(d - (now() at time zone 'utc')::date) <= 1 then d else (now() at time zone 'utc')::date end $$;
create function private.week_start() returns timestamptz language sql stable set search_path = '' as $$ select date_trunc('week', now() at time zone 'utc') at time zone 'utc' $$;
create function private.blocked(a uuid, b uuid) returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from public.blocks where (user_id = a and target = b) or (user_id = b and target = a)) $$;
create function private.hidden(viewer uuid, f public.fits) returns boolean language sql stable set search_path = '' as $$
  select private.blocked(viewer, f.user_id) or exists (select 1 from public.reports where user_id = viewer and fit_id = f.id) $$;

create function private.award(u uuid, k text, r text, n int, at timestamptz default now()) returns boolean language plpgsql set search_path = '' as $$
begin insert into public.points values (u, k, r, n, at) on conflict do nothing; return found; end $$;
create function private.note(u uuid, k text, a uuid, r text default null, at timestamptz default now()) returns void language sql set search_path = '' as $$
  insert into public.notes (user_id, kind, actor, ref, created_at) select u, k, a, r, at where u is distinct from a and not (a is not null and private.blocked(u, a)) $$;

-- Streaks forgive one missed day per 7 days ("laundry day").
create function private.streak(u uuid, today date) returns jsonb language plpgsql stable set search_path = '' as $$
declare d date; prev date; pardon date := '1900-01-01'; len int := 0; best int := 0; alive boolean; gap int;
begin
  for d in select distinct day from public.fits where user_id = u order by day loop
    if prev is null then len := 1;
    elsif d - prev = 1 then len := len + 1;
    elsif d - prev = 2 and d - pardon >= 7 then len := len + 1; pardon := d;
    else len := 1; pardon := '1900-01-01'; end if;
    best := greatest(best, len); prev := d;
  end loop;
  gap := coalesce(today - prev, 99);
  alive := gap <= 1 or (gap = 2 and today - pardon >= 7);
  return jsonb_build_object('current', case when alive then len else 0 end, 'best', best, 'laundry', gap = 2 and alive);
end $$;

create function private.reasons(u uuid) returns table (reason text, n int) language sql stable set search_path = '' as $$
  select v.reason, count(*)::int from public.votes v join public.battles b on b.id = v.battle_id
  where v.reason is not null and ((v.side = 'red' and b.red_user = u) or (v.side = 'blue' and b.blue_user = u)) group by v.reason order by 2 desc, 1 $$;

create function private.stats(u uuid) returns jsonb language sql stable set search_path = '' as $$
  with f as (select * from public.fits where user_id = u),
  p as (select x->>'source' source from f, jsonb_array_elements(f.pieces) x),
  b as (select b.winner, s.side, case s.side when 'red' then b.blue_user else b.red_user end opp,
      (select count(*) from public.votes where battle_id = b.id) total, (select count(*) from public.votes where battle_id = b.id and side <> s.side) lost
    from public.battles b cross join (values ('red'),('blue')) s(side) where b.status = 'done' and ((s.side = 'red' and b.red_user = u) or (s.side = 'blue' and b.blue_user = u)))
  select jsonb_build_object(
    'fits', (select count(*) from f), 'days30', (select count(distinct day) from f where day > (now() at time zone 'utc')::date - 30),
    'bestStreak', (private.streak(u, (now() at time zone 'utc')::date)->>'best')::int, 'briefs', (select count(distinct brief) from f),
    'styles', (select count(distinct t) from f, unnest(f.tags) t),
    'reworked', (select count(*) from p where source <> 'new'), 'thrifted', (select count(*) from p where source = 'thrifted'), 'handmade', (select count(*) from p where source = 'handmade'),
    'votes', (select count(*) from public.votes where user_id = u), 'votes30', (select count(*) from public.votes where user_id = u and created_at > now() - interval '30 days'),
    'originality', coalesce((select n from private.reasons(u) where reason = 'original'), 0),
    'commented', (select count(distinct c.fit_id) from public.comments c join public.fits x on x.id = c.fit_id where c.user_id = u and x.user_id <> u),
    'propsIn', (select count(*) from public.props r join f on f.id = r.fit_id where r.user_id <> u), 'saved', (select count(*) from public.saves where user_id = u),
    'answered', (select count(*) from public.battles where blue_user = u and target = u and status in ('live','done')), 'walkins', (select count(*) from public.battles where blue_user = u and target is null and status in ('live','done')),
    'fought', (select count(*) from b), 'wins', (select count(*) from b where winner = side), 'draws', (select count(*) from b where winner = 'draw'),
    'opponents', (select count(distinct opp) from b), 'sweeps', (select count(*) from b where winner = side and total >= 5 and lost = 0)) $$;

create function private.check_badges(u uuid) returns jsonb language plpgsql set search_path = '' as $$
declare s jsonb := private.stats(u); out jsonb;
begin
  with won as (insert into public.badges (user_id, code) select u, r.code from private.badge_rules r where (s->>r.stat)::int >= r.need on conflict do nothing returning code),
  n as (insert into public.notes (user_id, kind, ref) select u, 'badge', code from won)
  select coalesce(jsonb_agg(code), '[]') into out from won;
  return out;
end $$;

create function private.person(p public.profiles) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', p.id, 'username', p.username, 'name', p.name, 'avatar', p.avatar, 'sample', p.sample) $$;
create function private.person(u uuid) returns jsonb language sql stable set search_path = '' as $$ select private.person(p) from public.profiles p where p.id = u $$;

create function private.fit_json(f public.fits, viewer uuid) returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object('id', f.id, 'user', private.person(f.user_id), 'caption', f.caption, 'images', f.images, 'sketch', f.sketch, 'palette', f.palette, 'tags', f.tags, 'pieces', f.pieces,
    'brief', f.brief, 'currency', f.currency, 'created', f.created_at, 'mine', f.user_id = viewer,
    'props', (select count(*) from public.props where fit_id = f.id), 'comments', (select count(*) from public.comments where fit_id = f.id),
    'propped', exists (select 1 from public.props where fit_id = f.id and user_id = viewer), 'saved', exists (select 1 from public.saves where fit_id = f.id and user_id = viewer)) $$;

create function private.battle_json(b public.battles, viewer uuid) returns jsonb language plpgsql stable set search_path = '' as $$
declare mine text := case viewer when b.red_user then 'red' when b.blue_user then 'blue' end; v public.votes; r int; l int;
begin
  select * into v from public.votes where battle_id = b.id and user_id = viewer;
  select count(*) filter (where side = 'red'), count(*) filter (where side = 'blue') into r, l from public.votes where battle_id = b.id;
  return jsonb_build_object('id', b.id, 'status', b.status, 'theme', b.theme, 'created', b.created_at, 'ends', b.ends_at, 'winner', b.winner, 'mine', mine,
    'red', (select private.fit_json(f, viewer) from public.fits f where f.id = b.red_fit), 'blue', (select private.fit_json(f, viewer) from public.fits f where f.id = b.blue_fit),
    'target', private.person(b.target), 'total', r + l,
    -- Sealed until this viewer has voted or the bell has gone.
    'split', case when b.status = 'done' or v.side is not null then jsonb_build_object('red', r, 'blue', l) end,
    'vote', v.side, 'reason', v.reason,
    'talk', case when b.status = 'done' then (select reason from public.votes where battle_id = b.id and reason is not null group by reason order by count(*) desc, reason limit 1) end,
    'canVote', b.status = 'live' and b.ends_at > now() and mine is null and v.side is null);
end $$;

create function private.settle() returns void language plpgsql set search_path = '' as $$
declare b public.battles; r int; l int; w text; s record; res text;
begin
  update public.battles set status = 'expired' where status in ('open','pending') and created_at < now() - interval '48 hours';
  for b in select * from public.battles where status = 'live' and ends_at <= now() order by id for update skip locked loop
    select count(*) filter (where side = 'red'), count(*) filter (where side = 'blue') into r, l from public.votes where battle_id = b.id;
    w := case when r = l then 'draw' when r > l then 'red' else 'blue' end;
    update public.battles set status = 'done', winner = w where id = b.id;
    for s in select * from (values ('red', b.red_user, b.blue_user), ('blue', b.blue_user, b.red_user)) x(side, u, opp) loop
      res := case when w = 'draw' then 'draw' when w = s.side then 'win' else 'loss' end;
      perform private.award(s.u, res, b.id::text, case res when 'win' then 50 when 'draw' then 25 else 15 end, b.ends_at);
      perform private.note(s.u, 'result-' || res, s.opp, b.id::text, b.ends_at);
      perform private.check_badges(s.u);
    end loop;
  end loop;
end $$;

create function private.ranking(since timestamptz, until timestamptz) returns table (rank bigint, person jsonb, uid uuid, points bigint, wins bigint, losses bigint, draws bigint) language sql stable set search_path = '' as $$
  select row_number() over (order by sum(p.amount) desc, count(*) filter (where p.kind = 'win') desc, u.username), private.person(u.id), u.id, sum(p.amount),
    count(*) filter (where p.kind = 'win'), count(*) filter (where p.kind = 'loss'), count(*) filter (where p.kind = 'draw')
  from public.points p join public.profiles u on u.id = p.user_id where p.kind in ('win','loss','draw') and p.created_at >= since and p.created_at < until group by u.id, u.username $$;

create function private.can_judge(b public.battles, viewer uuid) returns boolean language sql stable set search_path = '' as $$
  select b.status = 'live' and b.ends_at > now() and viewer not in (b.red_user, b.blue_user)
    and not exists (select 1 from public.votes where battle_id = b.id and user_id = viewer)
    and not private.blocked(viewer, b.red_user) and not private.blocked(viewer, b.blue_user)
    and not exists (select 1 from public.reports where user_id = viewer and fit_id in (b.red_fit, b.blue_fit)) $$;

-- Locks and checks a fit before it enters a battle.
create function private.fighter(fit bigint, u uuid) returns bigint language plpgsql set search_path = '' as $$
begin
  perform 1 from public.fits where id = fit and user_id = u for update;
  if not found then raise exception 'Pick one of your own fits.'; end if;
  if exists (select 1 from public.battles where status in ('open','pending','live') and fit in (red_fit, blue_fit)) then raise exception 'That fit is already in a battle. Pick another one.'; end if;
  return fit;
end $$;
create function private.see_fit(fit bigint, viewer uuid) returns public.fits language plpgsql stable set search_path = '' as $$
declare f public.fits;
begin
  select * into f from public.fits where id = fit;
  if f.id is null or private.blocked(viewer, f.user_id) then raise exception 'That fit has left the wardrobe.'; end if;
  return f;
end $$;
create function private.see_user(who text, viewer uuid) returns uuid language plpgsql stable set search_path = '' as $$
declare u uuid;
begin
  select id into u from public.profiles where username = lower(ltrim(btrim(who), '@'));
  -- People you blocked can still be found by name, so you can unblock them. People who blocked you cannot.
  if u is null or exists (select 1 from public.blocks where user_id = u and target = viewer) then raise exception 'Nobody here goes by that name.'; end if;
  return u;
end $$;

/* ---------------------------------------------------------------- sign-up and storage */
create function private.new_user() returns trigger language plpgsql security definer set search_path = '' as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'); un text := lower(btrim(m->>'username'));
begin
  if un is null or un !~ '^[a-z0-9_.]{3,20}$' then raise exception 'Usernames are 3 to 20 letters, numbers, dots or underscores.'; end if;
  insert into public.profiles (id, username, name, style) values (new.id, un, coalesce(nullif(private.clean(m->>'name', 40), ''), un),
    private.clean_style(array(select jsonb_array_elements_text(case when jsonb_typeof(m->'style') = 'array' then m->'style' else '[]' end))));
  return new;
end $$;
create trigger fitcheck_new_user after insert on auth.users for each row execute function private.new_user();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('fits', 'fits', true, 5242880, array['image/jpeg']) on conflict (id) do nothing;
create policy "fitcheck: add to own folder" on storage.objects for insert to authenticated with check (bucket_id = 'fits' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "fitcheck: list own folder" on storage.objects for select to authenticated using (bucket_id = 'fits' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "fitcheck: delete from own folder" on storage.objects for delete to authenticated using (bucket_id = 'fits' and (storage.foldername(name))[1] = (select auth.uid())::text);

create function private.own_image(path text, u uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select path ~ ('^' || u::text || '/[a-z0-9-]{8,60}\.jpg$') and exists (select 1 from storage.objects where bucket_id = 'fits' and name = path) $$;

/* ---------------------------------------------------------------- what the app can call */
create function public.username_free(p_username text) returns boolean language sql stable security definer set search_path = '' as $$
  select lower(btrim(p_username)) ~ '^[a-z0-9_.]{3,20}$' and not exists (select 1 from public.profiles where username = lower(btrim(p_username))) $$;

create function public.whoami() returns jsonb language sql stable security definer set search_path = '' as $$
  select private.person(p) || jsonb_build_object('bio', p.bio, 'style', p.style, 'unseen', (select count(*) from public.notes where user_id = p.id and not seen)) from public.profiles p where p.id = auth.uid() $$;

create function public.today(p_day date, p_midnight timestamptz) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); d date := private.local_day(p_day); ev jsonb;
begin
  perform private.settle();
  select private.battle_json(b, u) into ev from public.battles b where b.status = 'live' and private.can_judge(b, u) order by (select count(*) from public.votes where battle_id = b.id), b.ends_at limit 1;
  if ev is null then
    select private.battle_json(b, u) into ev from public.battles b where b.status in ('live','done') and not private.blocked(u, b.red_user) and not private.blocked(u, b.blue_user) order by b.status = 'live' desc, b.ends_at desc limit 1;
  end if;
  return jsonb_build_object('day', d, 'event', ev, 'posted', exists (select 1 from public.fits where user_id = u and day = d),
    'votes', (select count(*) from public.votes where user_id = u and created_at >= greatest(p_midnight, now() - interval '24 hours')),
    'results', (select count(*) from public.notes where user_id = u and not seen and kind like 'result-%'),
    'incoming', (select count(*) from public.battles where target = u and status = 'pending'),
    'rank', (select rank from private.ranking(private.week_start(), 'infinity') where uid = u), 'streak', private.streak(u, d),
    'week', (select jsonb_agg(jsonb_build_object('day', x::date, 'on', exists (select 1 from public.fits where user_id = u and day = x::date)) order by x) from generate_series(d - 6, d, interval '1 day') x));
end $$;

create function public.feed(p_tab text default '', p_page int default 0) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.me(); off int := least(greatest(coalesce(p_page, 0), 0), 100) * 20; ids bigint[];
begin
  if p_tab in ('new','following') then
    select array_agg(id order by created_at desc, id desc) into ids from (select f.id, f.created_at from public.fits f where not private.hidden(u, f)
      and (p_tab = 'new' or f.user_id in (select target from public.follows where user_id = u)) order by f.created_at desc, f.id desc limit 21 offset off) x;
  else
    -- For you: your styles, people you follow and freshness, with popularity damped.
    -- Every sixth slot goes to a style you have not shown interest in.
    with taste as (select tag, sum(w)::numeric w from (
        select unnest(style) tag, 3 w from public.profiles where id = u
        union all select t, least(count(*), 6) from public.fits f join (select fit_id from public.props where user_id = u union all select fit_id from public.saves where user_id = u) x on x.fit_id = f.id, unnest(f.tags) t group by t) q group by tag),
    pool as (select f.* from public.fits f where f.user_id <> u and not private.hidden(u, f) order by f.created_at desc limit 400),
    scored as (select p.id, m.match, m.match * 2 + case when exists (select 1 from public.follows where user_id = u and target = p.user_id) then 1.5 else 0 end
        + 0.35 * log(2, 1 + (select count(*) from public.props where fit_id = p.id) + 2 * (select count(*) from public.comments where fit_id = p.id)) - 0.45 * extract(epoch from now() - p.created_at) / 86400 s
      from pool p, lateral (select coalesce(sum(t.w / (select max(w) from taste)), 0) match from taste t where t.tag = any (p.tags)) m),
    placed as (select id, case when match > 0 then rn + (rn - 1) / 5 else rn * 6 end pos, match from (select *, row_number() over (partition by match > 0 order by s desc, id) rn from scored) x)
    select array_agg(id order by pos, match desc, id) into ids from (select * from placed order by pos, match desc, id limit 21 offset off) x;
  end if;
  return jsonb_build_object('fits', coalesce((select jsonb_agg(private.fit_json(f, u) order by array_position(ids, f.id)) from public.fits f where f.id = any (ids[1:20])), '[]'), 'more', coalesce(cardinality(ids), 0) > 20);
end $$;

create function public.trends() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'tags', coalesce((select jsonb_agg(x) from (select t tag, count(*) filter (where f.created_at >= now() - interval '7 days') now, count(*) filter (where f.created_at < now() - interval '7 days') was
      from public.fits f, unnest(f.tags) t where f.created_at >= now() - interval '14 days' group by t having count(*) filter (where f.created_at >= now() - interval '7 days') > 0 order by 2 desc, 3, 1 limit 8) x), '[]'),
    'brands', coalesce((select jsonb_agg(brand) from (select min(p->>'brand') brand from public.fits f, jsonb_array_elements(f.pieces) p where p->>'brand' <> '' and f.created_at >= now() - interval '30 days' group by lower(p->>'brand') order by count(distinct f.id) desc, 1 limit 10) x), '[]')) $$;

create function public.search(p_q text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.me(); q text := ltrim(private.clean(p_q, 60), '#@'); k text;
begin
  if q = '' then return '{"people":[],"fits":[]}'; end if;
  k := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  return jsonb_build_object(
    'people', coalesce((select jsonb_agg(private.person(p)) from (select * from public.profiles x where (x.username ilike k or x.name ilike k) and not private.blocked(u, x.id) order by x.username limit 12) p), '[]'),
    'fits', coalesce((select jsonb_agg(private.fit_json(f, u) order by f.created_at desc) from (select x.* from public.fits x where not private.hidden(u, x) and (x.caption ilike k or exists (select 1 from unnest(x.tags) t where t ilike k)
      or exists (select 1 from jsonb_array_elements(x.pieces) p where p->>'brand' ilike k or p->>'name' ilike k)) order by x.created_at desc limit 40) f), '[]'));
end $$;

create function public.post_fit(p_caption text, p_images text[], p_sketch jsonb, p_palette text[], p_tags text[], p_pieces jsonb, p_brief boolean, p_currency text, p_day date) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); d date := private.local_day(p_day); imgs text[] := coalesce(p_images, '{}'); sk jsonb; b int; pcs jsonb; tg text[]; fid bigint; earned int := 0;
begin
  if (select count(*) from public.fits where user_id = u and created_at > now() - interval '1 day') >= 20 then raise exception 'That is 20 fits today. Come back tomorrow.'; end if;
  if cardinality(imgs) > 4 or exists (select 1 from unnest(imgs) i where not private.own_image(i, u)) then raise exception 'Upload those pictures again.'; end if;
  if cardinality(imgs) = 0 then
    if jsonb_typeof(p_sketch) is distinct from 'object' or length(p_sketch::text) > 1000 then raise exception 'Add a picture or draw the fit first.'; end if;
    sk := p_sketch;
  end if;
  select coalesce(array_agg(t), '{}') into tg from (select distinct regexp_replace(lower(left(x, 24)), '[^[:alnum:]]', '', 'g') t from unnest(p_tags) x limit 5) q where t <> '';
  select coalesce(jsonb_agg(jsonb_build_object('name', coalesce(nullif(n, ''), br), 'brand', br, 'price', pr, 'source', src, 'url', url)), '[]') into pcs from (
    select private.clean(x->>'name', 60) n, private.clean(x->>'brand', 40) br, case when x->>'price' ~ '^\d{1,9}(\.\d+)?$' then (x->>'price')::numeric end pr,
      case when x->>'source' in ('new','thrifted','handmade','handed') then x->>'source' else 'new' end src, case when x->>'url' ~* '^https?://\S{3,}$' and length(x->>'url') <= 500 then x->>'url' end url
    from jsonb_array_elements(case when jsonb_typeof(p_pieces) = 'array' then p_pieces else '[]' end) x limit 12) q where n <> '' or br <> '';
  if p_brief then b := (d - date '1970-01-01') % 14; end if;
  insert into public.fits (user_id, caption, images, sketch, palette, tags, pieces, brief, currency, day)
    values (u, private.clean(p_caption, 280), imgs, sk, coalesce((select array_agg(c) from (select c from unnest(p_palette) c where c ~ '^#[0-9a-fA-F]{6}$' limit 5) q), '{}'), tg, pcs, b, case when p_currency ~ '^[A-Z]{3}$' then p_currency else 'USD' end, d) returning id into fid;
  if private.award(u, 'fit', d::text, 20) then earned := 20; end if;
  if b is not null and private.award(u, 'brief', d::text, 15) then earned := earned + 15; end if;
  return jsonb_build_object('id', fid, 'earned', earned, 'badges', private.check_badges(u));
end $$;

create function public.get_fit(p_id bigint) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.me(); f public.fits := private.see_fit(p_id, u);
begin
  return jsonb_build_object('fit', private.fit_json(f, u),
    'comments', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'body', c.body, 'created', c.created_at, 'user', private.person(c.user_id), 'mine', c.user_id = u or f.user_id = u) order by c.id) from public.comments c where c.fit_id = f.id and not private.blocked(u, c.user_id)), '[]'),
    'battle', (select jsonb_build_object('id', b.id, 'status', b.status, 'theme', b.theme) from public.battles b where f.id in (b.red_fit, b.blue_fit) and b.status in ('live','done') order by b.id desc limit 1));
end $$;
-- Returns the picture paths so the app can remove the files too.
create function public.delete_fit(p_id bigint) returns text[] language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); imgs text[];
begin
  perform 1 from public.fits where id = p_id and user_id = u for update;
  if not found then raise exception 'That fit is already gone.'; end if;
  if exists (select 1 from public.battles where status in ('open','pending','live') and p_id in (red_fit, blue_fit)) then raise exception 'This fit is in a battle. Wait for the bell, then delete it.'; end if;
  delete from public.fits where id = p_id returning images into imgs;
  return imgs;
end $$;

create function public.set_props(p_fit bigint, p_on boolean) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); f public.fits := private.see_fit(p_fit, u);
begin
  if not p_on then delete from public.props where fit_id = f.id and user_id = u; return; end if;
  insert into public.props (fit_id, user_id) values (f.id, u) on conflict do nothing;
  if found and not exists (select 1 from public.notes where user_id = f.user_id and actor = u and kind = 'props' and ref = f.id::text) then perform private.note(f.user_id, 'props', u, f.id::text); end if;
end $$;
create function public.set_save(p_fit bigint, p_on boolean) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); f public.fits := private.see_fit(p_fit, u);
begin
  if p_on then insert into public.saves (user_id, fit_id) values (u, f.id) on conflict do nothing; else delete from public.saves where user_id = u and fit_id = f.id; end if;
end $$;
create function public.add_comment(p_fit bigint, p_body text) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); f public.fits := private.see_fit(p_fit, u); t text := private.clean(p_body, 300);
begin
  if t = '' then raise exception 'Write something first.'; end if;
  if (select count(*) from public.comments where user_id = u and created_at > now() - interval '1 hour') >= 40 then raise exception 'Slow down a little and try again soon.'; end if;
  insert into public.comments (fit_id, user_id, body) values (f.id, u, t);
  perform private.note(f.user_id, 'comment', u, f.id::text);
  return private.check_badges(u);
end $$;
create function public.delete_comment(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me();
begin
  delete from public.comments c where c.id = p_id and (c.user_id = u or exists (select 1 from public.fits f where f.id = c.fit_id and f.user_id = u));
  if not found then raise exception 'That comment is already gone.'; end if;
end $$;
create function public.report_fit(p_fit bigint, p_reason text default '') returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); f public.fits := private.see_fit(p_fit, u);
begin insert into public.reports (user_id, fit_id, reason) values (u, f.id, private.clean(p_reason, 200)) on conflict do nothing; end $$;

create function public.get_profile(p_username text, p_day date) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); t uuid := private.see_user(p_username, u); p public.profiles; s jsonb; blk boolean;
begin
  perform private.settle();
  select * into p from public.profiles where id = t;
  s := private.stats(t); blk := private.blocked(u, t);
  return jsonb_build_object('user', private.person(p) || jsonb_build_object('bio', p.bio, 'style', p.style), 'mine', t = u, 'blocked', blk, 'stats', s,
    'following', exists (select 1 from public.follows where user_id = u and target = t), 'followsYou', exists (select 1 from public.follows where user_id = t and target = u),
    'followers', (select count(*) from public.follows where target = t), 'followingCount', (select count(*) from public.follows where user_id = t),
    'points', (select coalesce(sum(amount), 0) from public.points where user_id = t), 'streak', private.streak(t, private.local_day(p_day)),
    'dna', coalesce((select jsonb_agg(x) from (select g tag, count(*) n from public.fits f, unnest(f.tags) g where f.user_id = t group by g order by 2 desc, 1 limit 6) x), '[]'),
    'reasons', coalesce((select jsonb_agg(r) from private.reasons(t) r), '[]'),
    'colours', coalesce((select jsonb_agg(c) from (select c from (select palette from public.fits where user_id = t order by created_at desc limit 40) f, unnest(f.palette) c group by c order by count(*) desc, c limit 12) x), '[]'),
    'badges', coalesce((select jsonb_object_agg(code, created_at) from public.badges where user_id = t), '{}'),
    'fits', case when blk then '[]' else coalesce((select jsonb_agg(private.fit_json(f, u) order by f.created_at desc) from (select x.* from public.fits x where x.user_id = t and not private.hidden(u, x) order by x.created_at desc limit 90) f), '[]') end,
    'saved', case when t = u then coalesce((select jsonb_agg(private.fit_json(f, u) order by x.created_at desc) from (select * from public.saves where user_id = u order by created_at desc limit 90) x join public.fits f on f.id = x.fit_id where not private.hidden(u, f)), '[]') end,
    'battles', case when blk then '[]' else coalesce((select jsonb_agg(private.battle_json(b, u) order by b.id desc) from (select * from public.battles where t in (red_user, blue_user) and status in ('live','done') order by id desc limit 10) b), '[]') end);
end $$;
create function public.people(p_username text, p_list text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.me(); t uuid;
begin
  if p_list = 'blocked' then return coalesce((select jsonb_agg(private.person(target)) from public.blocks where user_id = u), '[]'); end if;
  t := private.see_user(p_username, u);
  return coalesce((select jsonb_agg(private.person(x)) from (select case when p_list = 'followers' then user_id else target end x from public.follows where case when p_list = 'followers' then target else user_id end = t order by created_at desc limit 200) q where not private.blocked(u, x)), '[]');
end $$;
create function public.set_follow(p_username text, p_on boolean) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); t uuid := private.see_user(p_username, u);
begin
  if not p_on then delete from public.follows where user_id = u and target = t; return; end if;
  if t = u then raise exception 'You already follow your own style.'; end if;
  if private.blocked(u, t) then raise exception 'Unblock them first.'; end if;
  insert into public.follows (user_id, target) values (u, t) on conflict do nothing;
  if found and not exists (select 1 from public.notes where user_id = t and actor = u and kind = 'follow') then perform private.note(t, 'follow', u); end if;
end $$;
create function public.set_block(p_username text, p_on boolean) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); t uuid;
begin
  -- Looked up directly, so you can block someone who has already blocked you.
  select id into t from public.profiles where username = lower(p_username);
  if t is null or t = u then raise exception 'Nobody here goes by that name.'; end if;
  if not p_on then delete from public.blocks where user_id = u and target = t; return; end if;
  insert into public.blocks (user_id, target) values (u, t) on conflict do nothing;
  delete from public.follows where (user_id = u and target = t) or (user_id = t and target = u);
  delete from public.notes where user_id = u and actor = t;
  update public.battles set status = 'declined' where status = 'pending' and ((red_user = u and target = t) or (red_user = t and target = u));
end $$;

create function public.list_battles() returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me();
begin
  perform private.settle();
  return jsonb_build_object(
    'judge', coalesce((select jsonb_agg(private.battle_json(b, u)) from (select * from public.battles x where x.status = 'live' and private.can_judge(x, u) order by (select count(*) from public.votes where battle_id = x.id), x.ends_at limit 20) b), '[]'),
    'incoming', coalesce((select jsonb_agg(private.battle_json(b, u) order by b.id desc) from public.battles b where b.target = u and b.status = 'pending'), '[]'),
    'mine', coalesce((select jsonb_agg(private.battle_json(b, u) order by b.id desc) from public.battles b where u in (b.red_user, b.blue_user) and b.status in ('open','pending','live')), '[]'),
    'open', coalesce((select jsonb_agg(private.battle_json(b, u)) from (select * from public.battles x where x.status = 'open' and x.red_user <> u and not private.blocked(u, x.red_user) order by x.id desc limit 12) b), '[]'),
    'results', coalesce((select jsonb_agg(private.battle_json(b, u)) from (select * from public.battles x where x.status = 'done' and not private.blocked(u, x.red_user) and not private.blocked(u, x.blue_user) order by u in (x.red_user, x.blue_user) desc, x.ends_at desc limit 10) b), '[]'));
end $$;
create function public.get_battle(p_id bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); b public.battles;
begin
  perform private.settle();
  select * into b from public.battles where id = p_id;
  if b.id is null or private.blocked(u, b.red_user) or (b.blue_user is not null and private.blocked(u, b.blue_user)) then raise exception 'That battle is not here any more.'; end if;
  return private.battle_json(b, u) || jsonb_build_object('forMe', b.status in ('open','pending') and b.red_user <> u and (b.target is null or b.target = u));
end $$;
create function public.corner() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.me();
begin
  return jsonb_build_object('fits', coalesce((select jsonb_agg(private.fit_json(f, u) order by f.created_at desc) from (select x.* from public.fits x where x.user_id = u and not exists (select 1 from public.battles b where b.status in ('open','pending','live') and x.id in (b.red_fit, b.blue_fit)) order by x.created_at desc limit 60) f), '[]'),
    'friends', coalesce((select jsonb_agg(private.person(target) order by created_at desc) from public.follows where user_id = u), '[]'));
end $$;
create function public.start_battle(p_fit bigint, p_opponent text, p_theme text) returns bigint language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); t uuid; bid bigint; th text := case when p_theme in ('Anything goes','All black','Under 50 total','Thrift only','Layers','Loudest wins','One colour') then p_theme else 'Anything goes' end;
begin
  perform private.settle();
  if btrim(coalesce(p_opponent, '')) <> '' then
    t := private.see_user(p_opponent, u);
    if t = u then raise exception 'You cannot battle yourself.'; end if;
    if private.blocked(u, t) then raise exception 'Unblock them first.'; end if;
    if exists (select 1 from public.battles where status = 'pending' and ((red_user = u and target = t) or (red_user = t and target = u))) then raise exception 'There is already a challenge waiting between you two.'; end if;
  end if;
  if (select count(*) from public.battles where red_user = u and status in ('open','pending')) >= 5 then raise exception 'You already have 5 challenges out. Let some get answered first.'; end if;
  insert into public.battles (red_user, red_fit, target, theme, status) values (u, private.fighter(p_fit, u), t, th, case when t is null then 'open' else 'pending' end) returning id into bid;
  if t is not null then perform private.note(t, 'challenge', u, bid::text); end if;
  return bid;
end $$;
create function public.accept_battle(p_battle bigint, p_fit bigint) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); b public.battles;
begin
  perform private.settle();
  select * into b from public.battles where id = p_battle for update;
  if b.id is null or private.blocked(u, b.red_user) then raise exception 'That battle is not here any more.'; end if;
  if b.status = 'expired' then raise exception 'That challenge ran out of time.'; end if;
  if b.status not in ('open','pending') then raise exception 'Someone already answered that one.'; end if;
  if b.red_user = u or (b.target is not null and b.target <> u) then raise exception 'That challenge is for someone else.'; end if;
  update public.battles set blue_user = u, blue_fit = private.fighter(p_fit, u), status = 'live', ends_at = now() + interval '24 hours' where id = b.id;
  perform private.note(b.red_user, 'accepted', u, b.id::text);
  return private.check_badges(u);
end $$;
create function public.close_battle(p_battle bigint) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); b public.battles;
begin
  select * into b from public.battles where id = p_battle for update;
  if b.id is null or u is distinct from b.red_user and u is distinct from b.target then raise exception 'That challenge is for someone else.'; end if;
  if b.status not in ('open','pending') then raise exception 'That battle has already started.'; end if;
  update public.battles set status = 'declined' where id = b.id;
  if u <> b.red_user then perform private.note(b.red_user, 'declined', u, b.id::text); end if;
end $$;
-- A vote is final. The reason can be set afterwards, once the split is showing.
create function public.vote(p_battle bigint, p_side text default null, p_reason text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); b public.battles; won jsonb := '[]'; why text := case when p_reason in ('colour','layers','shape','detail','original') then p_reason end;
begin
  select * into b from public.battles where id = p_battle for share;
  if b.id is null or b.status <> 'live' or b.ends_at <= now() then raise exception 'The bell has gone on this one.'; end if;
  if u in (b.red_user, b.blue_user) then raise exception 'You cannot judge your own battle.'; end if;
  if private.blocked(u, b.red_user) or private.blocked(u, b.blue_user) then raise exception 'That battle is not here any more.'; end if;
  if p_side in ('red','blue') then
    insert into public.votes (battle_id, user_id, side, reason) values (b.id, u, p_side, why) on conflict do nothing;
    if found then
      -- The first 10 votes a day earn points, so tapping through everything is not a strategy.
      if (select count(*) from public.points where user_id = u and kind = 'vote' and created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc') < 10 then perform private.award(u, 'vote', b.id::text, 2); end if;
      won := private.check_badges(u);
    end if;
  elsif why is not null then update public.votes set reason = why where battle_id = b.id and user_id = u;
  end if;
  return jsonb_build_object('battle', private.battle_json(b, u), 'badges', won);
end $$;

create function public.rankings() returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); w timestamptz := private.week_start();
begin
  perform private.settle();
  return jsonb_build_object('ends', w + interval '7 days', 'rows', coalesce((select jsonb_agg(r order by r.rank) from private.ranking(w, 'infinity') r where r.rank <= 50), '[]'),
    'you', (select to_jsonb(r) from private.ranking(w, 'infinity') r where r.uid = u), 'champion', (select r.person from private.ranking(w - interval '7 days', w) r where r.rank = 1));
end $$;
create function public.inbox() returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); out jsonb;
begin
  perform private.settle();
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'ref', n.ref, 'seen', n.seen, 'created', n.created_at, 'actor', private.person(n.actor)) order by n.id desc), '[]') into out from (select * from public.notes where user_id = u order by id desc limit 80) n;
  update public.notes set seen = true where user_id = u and not seen;
  return out;
end $$;
create function public.update_profile(p_name text, p_bio text, p_style text[], p_avatar text) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); old text;
begin
  select avatar into old from public.profiles where id = u;
  if p_avatar is not null and p_avatar is distinct from old and not private.own_image(p_avatar, u) then raise exception 'Upload that picture again.'; end if;
  update public.profiles set name = coalesce(nullif(private.clean(p_name, 40), ''), username), bio = private.clean(p_bio, 160), style = private.clean_style(p_style), avatar = p_avatar where id = u;
end $$;
create function public.delete_me() returns void language plpgsql security definer set search_path = '' as $$
begin delete from auth.users where id = private.me(); end $$;

-- Functions are open to everyone by default in Postgres, so close them, then open to signed-in people only.
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('username_free','whoami','today','feed','trends','search','post_fit','get_fit','delete_fit','set_props','set_save','add_comment','delete_comment','report_fit','get_profile','people','set_follow','set_block','list_battles','get_battle','corner','start_battle','accept_battle','close_battle','vote','rankings','inbox','update_profile','delete_me') loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
grant execute on function public.username_free(text) to anon;

-- Ring the bell on time even when nobody has the app open. Screens also settle battles as they load,
-- so the game still works on a project without pg_cron.
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('fitcheck-settle', '* * * * *', 'select private.settle()');
exception when others then raise notice 'pg_cron is not available, so battles settle when someone opens the app.';
end $$;
