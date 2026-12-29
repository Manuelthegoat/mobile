-- The admin site: phone notifications, suspensions, and content that can change without an app update.
-- Adds to the earlier files and leaves existing data alone.

/* ---------------------------------------------------------------- tables */
alter table public.profiles add column suspended_at timestamptz, add column suspended_why text not null default '';

-- Ids start at 1000 so they never clash with the 14 briefs built into the app.
create table public.briefs (id int generated always as identity (start with 1000) primary key, day date not null unique, title text not null check (char_length(title) between 1 and 50), hint text not null default '');
create table public.themes (name text primary key check (char_length(name) between 1 and 24), place int not null default 0);
insert into public.themes select t, i from unnest(array['Anything goes','All black','Under 50 total','Thrift only','Layers','Loudest wins','One colour']) with ordinality x(t, i);
create table public.banner (one boolean primary key default true check (one), title text not null, body text not null default '', link text not null default '', until timestamptz, at timestamptz not null default now());

create table public.broadcasts (
  id bigint generated always as identity primary key, title text not null, body text not null, link text not null default '/', audience text not null,
  send_at timestamptz not null default now(), sent_at timestamptz, status text not null default 'scheduled' check (status in ('scheduled','sent','cancelled')),
  -- people: got it in Activity. phones: queued for a phone. arrived / failed: what Apple and Google answered.
  people int not null default 0, phones int not null default 0, arrived int not null default 0, failed int not null default 0, problem text not null default '',
  created_by uuid references public.profiles(id) on delete set null, created_at timestamptz not null default now());
create index on public.broadcasts (status, send_at);
create table public.devices (token text primary key, user_id uuid not null references public.profiles(id) on delete cascade, platform text not null default '', seen_at timestamptz not null default now());
create index on public.devices (user_id);
create table private.outbox (id bigint generated always as identity primary key, broadcast bigint not null references public.broadcasts(id) on delete cascade, token text not null, tries int not null default 0, after timestamptz not null default now());
-- Requests we are waiting to hear back about, and tickets to look up a quarter of an hour later.
create table private.push_calls (id bigint primary key, kind text not null, broadcasts bigint[] not null, tokens text[] not null, tickets text[], tries int[], at timestamptz not null default now());
create table private.tickets (ticket text primary key, broadcast bigint not null references public.broadcasts(id) on delete cascade, token text not null, at timestamptz not null default now());

do $$ declare t text; begin
  foreach t in array array['briefs','themes','banner','broadcasts','devices'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

/* ---------------------------------------------------------------- suspending an account */
create or replace function private.me() returns uuid language plpgsql stable set search_path = '' as $$
declare p public.profiles;
begin
  select * into p from public.profiles where id = auth.uid();
  if p.id is null then raise exception 'Log in to do that.'; end if;
  if p.suspended_at is not null then raise exception 'Your account is paused.'; end if;
  return p.id;
end $$;
create function private.suspended(u uuid) returns boolean language sql stable set search_path = '' as $$ select exists (select 1 from public.profiles where id = u and suspended_at is not null) $$;
create or replace function private.hidden(viewer uuid, f public.fits) returns boolean language sql stable set search_path = '' as $$
  select private.blocked(viewer, f.user_id) or private.suspended(f.user_id) or exists (select 1 from public.reports where user_id = viewer and fit_id = f.id) $$;
create or replace function private.see_fit(fit bigint, viewer uuid) returns public.fits language plpgsql stable set search_path = '' as $$
declare f public.fits;
begin
  select * into f from public.fits where id = fit;
  if f.id is null or private.blocked(viewer, f.user_id) or private.suspended(f.user_id) then raise exception 'That fit has left the wardrobe.'; end if;
  return f;
end $$;
create or replace function public.whoami() returns jsonb language sql stable security definer set search_path = '' as $$
  select private.person(p) || jsonb_build_object('bio', p.bio, 'style', p.style, 'role', private.role(p.id), 'unseen', (select count(*) from public.notes where user_id = p.id and not seen),
    'suspended', case when p.suspended_at is not null then p.suspended_why end) from public.profiles p where p.id = auth.uid() $$;
-- Leaving, and taking your pictures with you, stays possible while suspended.
create or replace function public.delete_me() returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Log in to do that.'; end if;
  delete from auth.users where id = auth.uid();
end $$;
create or replace function public.withdraw_mine() returns text[] language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); l public.looks; out text[] := '{}';
begin
  if u is null then raise exception 'Log in to do that.'; end if;
  for l in select * from public.looks where u in (wearer, invited) and status in ('pending','approved') for update loop out := out || private.withdraw(l); end loop;
  return out;
end $$;

/* ---------------------------------------------------------------- content the app reads */
create function public.content(p_day date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.me();
begin
  return jsonb_build_object(
    'brief', (select jsonb_build_object('title', title, 'hint', hint) from public.briefs where day = private.local_day(p_day)),
    'themes', (select jsonb_agg(name order by place, name) from public.themes),
    'banner', (select jsonb_build_object('title', title, 'body', body, 'link', link, 'at', at) from public.banner where until is null or until > now()));
end $$;
-- An answer to a brief that was written for the day counts as that brief, not the built-in one.
create function private.brief_of_day() returns trigger language plpgsql set search_path = '' as $$
begin new.brief := coalesce((select id from public.briefs where day = new.day), new.brief); return new; end $$;
create trigger fitcheck_brief before insert on public.fits for each row when (new.brief is not null) execute function private.brief_of_day();

create or replace function public.start_battle(p_fit bigint, p_opponent text, p_theme text) returns bigint language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); t uuid; bid bigint; th text := coalesce((select name from public.themes where name = p_theme), 'Anything goes');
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

create or replace function public.inbox() returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me(); out jsonb;
begin
  perform private.settle();
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'ref', n.ref, 'seen', n.seen, 'created', n.created_at, 'actor', private.person(n.actor),
    'news', case when n.kind = 'news' then (select jsonb_build_object('title', b.title, 'body', b.body, 'link', b.link) from public.broadcasts b where b.id = n.ref::bigint) end) order by n.id desc), '[]')
    into out from (select * from public.notes where user_id = u order by id desc limit 80) n;
  update public.notes set seen = true where user_id = u and not seen;
  return out;
end $$;

/* ---------------------------------------------------------------- phones */
create function public.save_device(p_token text, p_platform text) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.me();
begin
  if p_token is null or p_token !~ '^Expo(nent)?PushToken\[[A-Za-z0-9_:-]{8,200}\]$' then raise exception 'That phone can’t get notifications.'; end if;
  -- A phone belongs to whoever is logged in on it now.
  insert into public.devices (token, user_id, platform) values (p_token, u, left(coalesce(p_platform, ''), 10)) on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, seen_at = now();
  delete from public.devices where user_id = u and token not in (select token from public.devices where user_id = u order by seen_at desc limit 10);
end $$;
create function public.drop_device(p_token text) returns void language sql security definer set search_path = '' as $$ delete from public.devices where token = p_token and user_id = auth.uid() $$;

/* ---------------------------------------------------------------- sending */
create function private.audience(a text, by_user uuid) returns setof uuid language sql stable set search_path = '' as $$
  select p.id from public.profiles p where not p.sample and p.suspended_at is null and case
    when a = 'all' then true
    when a = 'verified' then p.verified_at is not null
    when a = 'team' then private.role(p.id) is not null
    when a = 'me' then p.id = by_user
    when a ~ '^event:[0-9]{1,18}$' then exists (select 1 from public.going where event_id = split_part(a, ':', 2)::bigint and user_id = p.id) or exists (select 1 from public.stamps where event_id = split_part(a, ':', 2)::bigint and user_id = p.id)
    else false end $$;
-- Only screens inside the app, never a web address.
create function private.clean_link(l text) returns text language plpgsql immutable set search_path = '' as $$
begin
  l := btrim(coalesce(l, ''));
  if l = '' then return '/'; end if;
  if l !~ '^/([a-z0-9_.-]+(/[a-z0-9_.-]+)*)?$' then raise exception 'The link has to be a screen in the app, like /irl.'; end if;
  return l;
end $$;

-- Talks to Expo's push service through pg_net. Answers arrive later, so each run reads the last run's answers first.
create function private.push() returns void language plpgsql set search_path = '' as $$
declare c record; r record; j jsonb; i int; res jsonb; req bigint; fail text; x int;
begin
  if to_regnamespace('net') is null then
    update public.broadcasts set problem = 'Phone notifications need the pg_net extension.' where id in (select broadcast from private.outbox);
    delete from private.outbox;
    return;
  end if;
  for c in select p.*, a.status_code, a.content, a.error_msg from private.push_calls p join net._http_response a on a.id = p.id loop
    begin j := c.content::jsonb; exception when others then j := null; end;
    if c.kind = 'send' then
      fail := case when c.status_code = 200 then null else left(coalesce(j->'errors'->0->>'message', c.error_msg, 'Expo answered ' || c.status_code, 'No answer from Expo.'), 300) end;
      for i in 1 .. cardinality(c.tokens) loop
        res := case when jsonb_typeof(j->'data') = 'array' then j->'data'->(i - 1) end;
        if (c.status_code = 429 or c.status_code >= 500) and c.tries[i] < 3 then
          insert into private.outbox (broadcast, token, tries, after) values (c.broadcasts[i], c.tokens[i], c.tries[i] + 1, now() + interval '1 minute' * (c.tries[i] + 1));
        elsif fail is null and res->>'status' = 'ok' and res->>'id' is not null then
          insert into private.tickets (ticket, broadcast, token) values (res->>'id', c.broadcasts[i], c.tokens[i]) on conflict do nothing;
        else
          if res->'details'->>'error' = 'DeviceNotRegistered' then delete from public.devices where token = c.tokens[i]; end if;
          update public.broadcasts set failed = failed + 1, problem = case when res->'details'->>'error' = 'DeviceNotRegistered' then problem else left(coalesce(fail, res->>'message', 'Unknown answer from Expo.'), 300) end where id = c.broadcasts[i];
        end if;
      end loop;
    else
      for i in 1 .. cardinality(c.tickets) loop
        res := j->'data'->(c.tickets[i]);
        if res->>'status' = 'ok' then update public.broadcasts set arrived = arrived + 1 where id = c.broadcasts[i];
        elsif res->>'status' = 'error' then
          if res->'details'->>'error' = 'DeviceNotRegistered' then delete from public.devices where token = c.tokens[i]; end if;
          update public.broadcasts set failed = failed + 1, problem = case when res->'details'->>'error' = 'DeviceNotRegistered' then problem else left(coalesce(res->>'message', 'Unknown error.'), 300) end where id = c.broadcasts[i];
        end if;
      end loop;
    end if;
    delete from private.push_calls where id = c.id;
  end loop;
  -- Never answered. Sending again could buzz people twice, so it is left alone.
  delete from private.push_calls where at < now() - interval '1 hour';

  -- Expo takes 100 messages in a request and 600 a second, so 600 a minute is as fast as this goes.
  for x in 1 .. 6 loop
    with batch as (delete from private.outbox where id in (select id from private.outbox where after <= now() order by id limit 100) returning *)
      select array_agg(o.token order by o.id) tokens, array_agg(o.broadcast order by o.id) broadcasts, array_agg(o.tries order by o.id) tries,
        jsonb_agg(jsonb_build_object('to', o.token, 'title', b.title, 'body', b.body, 'sound', 'default', 'channelId', 'news', 'data', jsonb_build_object('url', b.link)) order by o.id) body
      into r from batch o join public.broadcasts b on b.id = o.broadcast;
    exit when r.tokens is null;
    req := net.http_post(url := 'https://exp.host/--/api/v2/push/send', body := r.body, headers := '{"Content-Type":"application/json","Accept":"application/json"}'::jsonb, timeout_milliseconds := 20000);
    insert into private.push_calls (id, kind, broadcasts, tokens, tries) values (req, 'send', r.broadcasts, r.tokens, r.tries);
  end loop;
  with due as (delete from private.tickets where ticket in (select ticket from private.tickets where at < now() - interval '15 minutes' order by at limit 1000) returning *)
    select array_agg(ticket order by ticket) tickets, array_agg(broadcast order by ticket) broadcasts, array_agg(token order by ticket) tokens into r from due;
  if r.tickets is not null then
    req := net.http_post(url := 'https://exp.host/--/api/v2/push/getReceipts', body := jsonb_build_object('ids', to_jsonb(r.tickets)), headers := '{"Content-Type":"application/json","Accept":"application/json"}'::jsonb, timeout_milliseconds := 20000);
    insert into private.push_calls (id, kind, broadcasts, tokens, tickets) values (req, 'receipts', r.broadcasts, r.tokens, r.tickets);
  end if;
end $$;

create function private.deliver() returns void language plpgsql set search_path = '' as $$
declare b public.broadcasts; n int; m int;
begin
  -- One run at a time, so nobody gets the same message twice.
  if not pg_try_advisory_xact_lock(727274) then return; end if;
  for b in select * from public.broadcasts where status = 'scheduled' and send_at <= now() order by send_at for update loop
    insert into public.notes (user_id, kind, ref) select a, 'news', b.id::text from private.audience(b.audience, b.created_by) a;
    get diagnostics n = row_count;
    insert into private.outbox (broadcast, token) select b.id, d.token from private.audience(b.audience, b.created_by) a join public.devices d on d.user_id = a;
    get diagnostics m = row_count;
    update public.broadcasts set status = 'sent', sent_at = now(), people = n, phones = m where id = b.id;
  end loop;
  -- Trouble with the push service must not undo what already reached Activity.
  begin perform private.push(); exception when others then raise warning 'Fitcheck push: %', sqlerrm; end;
end $$;

/* ---------------------------------------------------------------- the admin site */
create function public.admin_overview() returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.staff('editor'); w timestamptz := now() - interval '7 days';
begin
  perform private.deliver();
  return jsonb_build_object('role', private.role(u),
    'people', (select count(*) from public.profiles where not sample), 'joined', (select count(*) from public.profiles where not sample and created_at > w), 'samples', (select count(*) from public.profiles where sample),
    'fits', (select count(*) from public.fits f join public.profiles p on p.id = f.user_id where not p.sample and f.created_at > w), 'posters', (select count(distinct f.user_id) from public.fits f join public.profiles p on p.id = f.user_id where not p.sample and f.created_at > w),
    'votes', (select count(*) from public.votes v join public.profiles p on p.id = v.user_id where not p.sample and v.created_at > w), 'live', (select count(*) from public.battles where status = 'live'),
    'phones', (select count(distinct user_id) from public.devices), 'reports', (select count(*) from private.open_reports()), 'verify', (select count(*) from public.verifications where status = 'waiting'),
    'photos', (select count(*) from public.looks where status = 'pending'), 'suspended', (select count(*) from public.profiles where suspended_at is not null),
    'log', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'who', (select username from public.profiles where id = l.actor), 'action', l.action,
      'ref', case when l.ref ~ '^[0-9a-f-]{36}$' then (select username from public.profiles where id = l.ref::uuid) else l.ref end, 'at', l.created_at) order by l.id desc) from (select * from private.log order by id desc limit 12) l), '[]'));
end $$;

create function public.admin_people(p_q text default '', p_filter text default '', p_page int default 0) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.staff('editor'); q text := ltrim(private.clean(p_q, 40), '@'); k text; off int := least(greatest(coalesce(p_page, 0), 0), 4000) * 25; l jsonb;
begin
  k := '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  select coalesce(jsonb_agg(private.person(p) || jsonb_build_object('joined', p.created_at, 'role', private.role(p.id), 'suspended', case when p.suspended_at is not null then p.suspended_why end,
      'fits', (select count(*) from public.fits where user_id = p.id), 'followers', (select count(*) from public.follows where target = p.id),
      'reports', (select count(*) from public.reports r join public.fits f on f.id = r.fit_id where f.user_id = p.id)) order by p.created_at desc, p.id), '[]') into l
    from (select * from public.profiles x where (x.username ilike k or x.name ilike k) and case p_filter when 'suspended' then x.suspended_at is not null when 'verified' then x.verified_at is not null when 'team' then private.role(x.id) is not null when 'sample' then x.sample else true end
      order by x.created_at desc, x.id limit 26 offset off) p;
  return jsonb_build_object('rows', case when jsonb_array_length(l) > 25 then l - 25 else l end, 'more', jsonb_array_length(l) > 25);
end $$;

create function public.set_suspended(p_user uuid, p_on boolean, p_why text default '') returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.staff('editor');
begin
  if p_on and private.role(p_user) is not null then raise exception 'Take them off the team first.'; end if;
  update public.profiles set suspended_at = case when p_on then coalesce(suspended_at, now()) end, suspended_why = case when p_on then private.clean(p_why, 200) else '' end where id = p_user;
  if not found then raise exception 'That account is gone.'; end if;
  if p_on then delete from public.devices where user_id = p_user; end if;
  perform private.record(u, case when p_on then 'suspended' else 'suspension lifted' end, p_user::text);
end $$;
-- For someone the team already knows, without the code.
create function public.give_tick(p_user uuid) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.staff('editor');
begin
  if p_user = u and private.role(u) <> 'owner' then raise exception 'Someone else on the team has to check yours.'; end if;
  update public.profiles set verified_at = now() where id = p_user and verified_at is null;
  if not found then raise exception 'They’re already verified.'; end if;
  insert into public.verifications (user_id, status, decided_at) values (p_user, 'approved', now()) on conflict (user_id) do update set status = 'approved', why = '', decided_at = now();
  perform private.note(p_user, 'verified', null, (select username from public.profiles where id = p_user));
  perform private.record(u, 'verified', p_user::text);
end $$;

create function public.admin_content() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.staff('editor');
begin
  return jsonb_build_object(
    'briefs', coalesce((select jsonb_agg(jsonb_build_object('day', b.day, 'title', b.title, 'hint', b.hint, 'answers', (select count(*) from public.fits where brief = b.id)) order by b.day) from public.briefs b where b.day >= (now() at time zone 'utc')::date - 7), '[]'),
    'themes', (select jsonb_agg(name order by place, name) from public.themes),
    'banner', (select jsonb_build_object('title', title, 'body', body, 'link', link, 'until', until) from public.banner));
end $$;
create function public.save_brief(p_day date, p_title text, p_hint text) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.staff('editor'); t text := private.clean(p_title, 50);
begin
  if p_day is null or p_day < (now() at time zone 'utc')::date - 1 then raise exception 'Pick today or a later day.'; end if;
  if t = '' then raise exception 'Give the brief a title.'; end if;
  insert into public.briefs (day, title, hint) values (p_day, t, private.clean(p_hint, 140)) on conflict (day) do update set title = excluded.title, hint = excluded.hint;
  perform private.record(u, 'brief saved', p_day::text);
end $$;
create function public.delete_brief(p_day date) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.staff('editor');
begin delete from public.briefs where day = p_day; perform private.record(u, 'brief removed', p_day::text); end $$;
create function public.save_themes(p_names text[]) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.staff('editor'); n text[];
begin
  select array_agg(t order by i) into n from (select private.clean(x, 24) t, min(i) i from unnest(p_names) with ordinality q(x, i) group by 1) y where t <> '';
  if coalesce(cardinality(n), 0) not between 1 and 20 then raise exception 'Keep between 1 and 20 themes.'; end if;
  -- The one every battle can fall back on.
  if not 'Anything goes' = any (n) then n := array['Anything goes'] || n; end if;
  delete from public.themes where name <> all (n);
  insert into public.themes select t, i from unnest(n) with ordinality q(t, i) on conflict (name) do update set place = excluded.place;
  perform private.record(u, 'themes saved', cardinality(n) || ' themes');
end $$;
create function public.save_banner(p_title text, p_body text default '', p_link text default '', p_until timestamptz default null) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.staff('editor'); t text := private.clean(p_title, 60);
begin
  delete from public.banner where one;
  if t <> '' then insert into public.banner (title, body, link, until) values (t, private.clean(p_body, 160), case when btrim(coalesce(p_link, '')) = '' then '' else private.clean_link(p_link) end, p_until); end if;
  perform private.record(u, case when t = '' then 'banner removed' else 'banner saved' end, t);
end $$;

create function public.admin_broadcasts() returns jsonb language plpgsql security definer set search_path = '' as $$
declare u uuid := private.staff('owner');
begin
  perform private.deliver();
  return jsonb_build_object(
    'list', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'title', b.title, 'body', b.body, 'link', b.link, 'audience', case when b.audience like 'event:%' then coalesce((select 'Going to ' || title from public.events where id = split_part(b.audience, ':', 2)::bigint), 'An event') else b.audience end,
      'at', coalesce(b.sent_at, b.send_at), 'status', b.status, 'people', b.people, 'phones', b.phones, 'arrived', b.arrived, 'failed', b.failed, 'problem', b.problem) order by coalesce(b.sent_at, b.send_at) desc) from (select * from public.broadcasts order by coalesce(sent_at, send_at) desc limit 50) b), '[]'),
    'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'title', e.title) order by e.starts_at desc) from (select * from public.events where status <> 'draft' order by starts_at desc limit 20) e), '[]'));
end $$;
create function public.audience_size(p_audience text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := private.staff('owner');
begin return (select jsonb_build_object('people', count(*), 'phones', count(*) filter (where exists (select 1 from public.devices where user_id = a))) from private.audience(p_audience, u) a); end $$;
create function public.send_broadcast(p_title text, p_body text, p_link text, p_audience text, p_at timestamptz default null) returns bigint language plpgsql security definer set search_path = '' as $$
declare u uuid := private.staff('owner'); t text := private.clean(p_title, 60); m text := private.clean(p_body, 180); r bigint;
begin
  if t = '' or m = '' then raise exception 'Add a title and a message.'; end if;
  if p_audience is null or p_audience !~ '^(all|verified|team|me|event:[0-9]{1,18})$' then raise exception 'Choose who gets it.'; end if;
  if p_at > now() + interval '90 days' then raise exception 'Schedule it within the next 90 days.'; end if;
  if p_at < now() - interval '5 minutes' then raise exception 'That time has already passed.'; end if;
  perform pg_advisory_xact_lock(727275);
  if p_audience <> 'me' and exists (select 1 from public.broadcasts where title = t and body = m and audience = p_audience and status <> 'cancelled' and created_at > now() - interval '10 minutes') then raise exception 'You sent that a moment ago.'; end if;
  insert into public.broadcasts (title, body, link, audience, send_at, created_by) values (t, m, private.clean_link(p_link), p_audience, greatest(coalesce(p_at, now()), now()), u) returning id into r;
  perform private.record(u, case when p_at > now() then 'notification scheduled' else 'notification sent' end, t);
  perform private.deliver();
  return r;
end $$;
create function public.cancel_broadcast(p_id bigint) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := private.staff('owner');
begin
  update public.broadcasts set status = 'cancelled' where id = p_id and status = 'scheduled';
  if not found then raise exception 'It has already gone out.'; end if;
  perform private.record(u, 'notification cancelled', p_id::text);
end $$;

/* ---------------------------------------------------------------- who can call what */
do $$ declare f regprocedure; begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('content','save_device','drop_device','admin_overview','admin_people','set_suspended','give_tick','admin_content','save_brief','delete_brief','save_themes','save_banner','admin_broadcasts','audience_size','send_broadcast','cancel_broadcast') loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
do $$ begin create extension if not exists pg_net; exception when others then raise notice 'pg_net is not available, so notifications only show inside the app.'; end $$;
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('fitcheck-deliver', '* * * * *', 'select private.deliver()');
exception when others then raise notice 'pg_cron is not available, so scheduled notifications go out when someone opens the admin site.';
end $$;
notify pgrst, 'reload schema';
