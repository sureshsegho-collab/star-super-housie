-- Run this file once in the Supabase SQL Editor.
-- All admin write operations are checked on the database using the auth email.

create or replace function public.is_housie_admin()
returns boolean
language sql
stable
as $$
  select auth.uid() is not null
    and lower(coalesce(auth.jwt() ->> 'email', '')) in (
      'sureshsegho@gmail.com',
      'mamapobo933@gmail.com'
    );
$$;

create table if not exists public.games (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique,
  title text not null default 'Super Housie',
  status text not null default 'waiting' check (status in ('waiting', 'running', 'finished')),
  ticket_limit integer not null default 90 check (ticket_limit between 1 and 500),
  scheduled_at timestamptz,
  draw_interval_seconds integer not null default 8 check (draw_interval_seconds between 3 and 60),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.games
  add column if not exists ticket_limit integer not null default 90;
alter table public.games
  add column if not exists scheduled_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'games_ticket_limit_check'
      and conrelid = 'public.games'::regclass
  ) then
    alter table public.games
      add constraint games_ticket_limit_check check (ticket_limit between 1 and 500);
  end if;
end $$;

create table if not exists public.tickets (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.games(id) on delete cascade,
  ticket_number integer not null check (ticket_number between 1 and 99999),
  player_name text not null check (length(trim(player_name)) between 1 and 60),
  numbers jsonb not null check (
    jsonb_typeof(numbers) = 'array'
    and jsonb_array_length(numbers) = 3
  ),
  created_at timestamptz not null default now(),
  unique (game_id, ticket_number)
);

create table if not exists public.called_numbers (
  game_id uuid not null references public.games(id) on delete cascade,
  number integer not null check (number between 1 and 90),
  order_index integer not null check (order_index between 1 and 90),
  drawn_at timestamptz not null default now(),
  primary key (game_id, number),
  unique (game_id, order_index)
);

create table if not exists public.winners (
  game_id uuid not null references public.games(id) on delete cascade,
  category text not null check (category in ('early_five', 'top_line', 'middle_line', 'bottom_line', 'full_house')),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  winner_name text not null,
  ticket_number integer not null,
  called_at_order integer not null check (called_at_order between 1 and 90),
  created_at timestamptz not null default now(),
  primary key (game_id, category)
);

create index if not exists tickets_game_id_idx on public.tickets(game_id);
create index if not exists called_numbers_game_order_idx on public.called_numbers(game_id, order_index);
create index if not exists winners_game_id_idx on public.winners(game_id);

alter table public.games enable row level security;
alter table public.tickets enable row level security;
alter table public.called_numbers enable row level security;
alter table public.winners enable row level security;

drop policy if exists "Games are visible to players" on public.games;
create policy "Games are visible to players" on public.games
  for select to anon, authenticated using (true);

drop policy if exists "Admins create games" on public.games;
create policy "Admins create games" on public.games
  for insert to authenticated with check (public.is_housie_admin() and created_by = auth.uid());

drop policy if exists "Admins update games" on public.games;
create policy "Admins update games" on public.games
  for update to authenticated using (public.is_housie_admin() and created_by = auth.uid())
  with check (public.is_housie_admin() and created_by = auth.uid());

drop policy if exists "Admins delete games" on public.games;
create policy "Admins delete games" on public.games
  for delete to authenticated using (
    public.is_housie_admin()
    and created_by = auth.uid()
    and status = 'finished'
  );

drop policy if exists "Admins read tickets" on public.tickets;
create policy "Admins read tickets" on public.tickets
  for select to authenticated using (
    public.is_housie_admin()
    and exists (select 1 from public.games g where g.id = game_id and g.created_by = auth.uid())
  );

drop policy if exists "Admins create tickets" on public.tickets;
create policy "Admins create tickets" on public.tickets
  for insert to authenticated with check (
    public.is_housie_admin()
    and exists (
      select 1 from public.games g
      where g.id = game_id
        and g.created_by = auth.uid()
        and g.status <> 'finished'
        and ticket_number <= g.ticket_limit
    )
  );

drop policy if exists "Admins update tickets" on public.tickets;
create policy "Admins update tickets" on public.tickets
  for update to authenticated using (
    public.is_housie_admin()
    and exists (
      select 1 from public.games g
      where g.id = game_id and g.created_by = auth.uid() and g.status <> 'finished'
    )
  ) with check (
    public.is_housie_admin()
    and exists (
      select 1 from public.games g
      where g.id = game_id
        and g.created_by = auth.uid()
        and g.status <> 'finished'
        and ticket_number <= g.ticket_limit
    )
  );

drop policy if exists "Admins delete tickets" on public.tickets;
create policy "Admins delete tickets" on public.tickets
  for delete to authenticated using (
    public.is_housie_admin()
    and exists (select 1 from public.games g where g.id = game_id and g.created_by = auth.uid())
  );

drop policy if exists "Called numbers are visible to players" on public.called_numbers;
create policy "Called numbers are visible to players" on public.called_numbers
  for select to anon, authenticated using (true);

drop policy if exists "Admins add called numbers" on public.called_numbers;
create policy "Admins add called numbers" on public.called_numbers
  for insert to authenticated with check (
    public.is_housie_admin()
    and exists (select 1 from public.games g where g.id = game_id and g.created_by = auth.uid())
  );

drop policy if exists "Winners are visible to players" on public.winners;
create policy "Winners are visible to players" on public.winners
  for select to anon, authenticated using (true);

grant select on public.games, public.called_numbers, public.winners to anon, authenticated;
grant insert, update, delete on public.games to authenticated;
grant select, insert, update, delete on public.tickets to authenticated;
grant insert on public.called_numbers to authenticated;

drop function if exists public.player_ticket(text, text, integer);
drop function if exists public.player_ticket(text, integer);

create or replace function public.player_ticket(
  p_game_id uuid,
  p_player_name text,
  p_ticket_number integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.games%rowtype;
  v_ticket public.tickets%rowtype;
begin
  select * into v_game
  from public.games
  where id = p_game_id and status in ('waiting', 'running');

  if not found then
    raise exception 'This game is no longer available.';
  end if;

  select t.*
  into v_ticket
  from public.tickets t
  where t.game_id = p_game_id
    and t.ticket_number = p_ticket_number
    and lower(trim(t.player_name)) = lower(trim(p_player_name))
  limit 1;

  if not found then
    raise exception 'Player name or ticket number is incorrect for the selected game.';
  end if;

  return jsonb_build_object(
    'game', jsonb_build_object(
      'id', v_game.id,
      'room_code', v_game.room_code,
      'title', v_game.title,
      'status', v_game.status,
      'scheduled_at', v_game.scheduled_at,
      'draw_interval_seconds', v_game.draw_interval_seconds
    ),
    'ticket', jsonb_build_object(
      'id', v_ticket.id,
      'ticket_number', v_ticket.ticket_number,
      'player_name', v_ticket.player_name,
      'numbers', v_ticket.numbers
    )
  );
end;
$$;

revoke all on function public.player_ticket(uuid, text, integer) from public;
grant execute on function public.player_ticket(uuid, text, integer) to anon, authenticated;

drop function if exists public.public_game_availability();
create or replace function public.public_game_availability()
returns table (
  id uuid,
  room_code text,
  title text,
  status text,
  ticket_limit integer,
  scheduled_at timestamptz,
  sold_ticket_numbers integer[]
)
language sql
stable
security definer
set search_path = public
as $$
  select g.id, g.room_code, g.title, g.status, g.ticket_limit, g.scheduled_at,
         coalesce(
           array_agg(t.ticket_number order by t.ticket_number)
             filter (where t.ticket_number is not null),
           '{}'::integer[]
         ) as sold_ticket_numbers
  from public.games g
  left join public.tickets t on t.game_id = g.id
  where g.status in ('waiting', 'running')
  group by g.id, g.room_code, g.title, g.status, g.ticket_limit, g.scheduled_at, g.created_at
  order by g.created_at desc;
$$;

revoke all on function public.public_game_availability() from public;
grant execute on function public.public_game_availability() to anon, authenticated;

create or replace function public.called_count(p_game_id uuid, p_numbers jsonb, p_row integer default null)
returns integer
language sql
stable
set search_path = public
as $$
  select count(cn.number)::integer
  from jsonb_array_elements(p_numbers) with ordinality as r(row_data, row_number)
  cross join lateral jsonb_array_elements(r.row_data) as c(cell)
  join public.called_numbers cn
    on cn.game_id = p_game_id
   and cn.number = (c.cell #>> '{}')::integer
  where c.cell <> 'null'::jsonb
    and (p_row is null or r.row_number = p_row);
$$;

create or replace function public.max_called_order(p_game_id uuid, p_numbers jsonb, p_row integer default null)
returns integer
language sql
stable
set search_path = public
as $$
  select max(cn.order_index)::integer
  from jsonb_array_elements(p_numbers) with ordinality as r(row_data, row_number)
  cross join lateral jsonb_array_elements(r.row_data) as c(cell)
  join public.called_numbers cn
    on cn.game_id = p_game_id
   and cn.number = (c.cell #>> '{}')::integer
  where c.cell <> 'null'::jsonb
    and (p_row is null or r.row_number = p_row);
$$;

create or replace function public.select_housie_winners()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_category text;
  v_row integer;
  v_required integer;
  v_order integer;
  v_ticket_id uuid;
  v_ticket_number integer;
  v_ticket_name text;
begin
  foreach v_category in array array['early_five', 'top_line', 'middle_line', 'bottom_line', 'full_house']
  loop
    if exists (select 1 from public.winners where game_id = new.game_id and category = v_category) then
      continue;
    end if;

    v_row := case v_category
      when 'top_line' then 1
      when 'middle_line' then 2
      when 'bottom_line' then 3
      else null
    end;
    v_required := case
      when v_category = 'early_five' then 5
      when v_category = 'full_house' then 15
      else 5
    end;

    select t.id, t.ticket_number, t.player_name,
           public.max_called_order(t.game_id, t.numbers, v_row)
    into v_ticket_id, v_ticket_number, v_ticket_name, v_order
    from public.tickets t
    where t.game_id = new.game_id
      and public.called_count(t.game_id, t.numbers, v_row) >= v_required
    order by public.max_called_order(t.game_id, t.numbers, v_row), t.ticket_number
    limit 1;

    if found then
      insert into public.winners(game_id, category, ticket_id, winner_name, ticket_number, called_at_order)
      values (new.game_id, v_category, v_ticket_id, v_ticket_name, v_ticket_number, v_order)
      on conflict (game_id, category) do nothing;
    end if;
  end loop;
  return new;
end;
$$;

drop trigger if exists called_number_selects_winners on public.called_numbers;
create trigger called_number_selects_winners
  after insert on public.called_numbers
  for each row execute function public.select_housie_winners();

create or replace function public.draw_next_number(p_game_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.games%rowtype;
  v_next integer;
  v_order integer;
  v_latest timestamptz;
begin
  if not public.is_housie_admin() then
    raise exception 'Only an authorized administrator can call numbers.';
  end if;

  select * into v_game
  from public.games
  where id = p_game_id and created_by = auth.uid()
  for update;

  if not found then
    raise exception 'Game not found.';
  end if;
  if v_game.status <> 'running' then
    return jsonb_build_object('drawn', false, 'finished', v_game.status = 'finished');
  end if;

  select max(drawn_at), count(*)::integer + 1
  into v_latest, v_order
  from public.called_numbers
  where game_id = p_game_id;

  if v_order > 1 and now() < v_latest + make_interval(secs => v_game.draw_interval_seconds) then
    return jsonb_build_object('drawn', false, 'finished', false);
  end if;

  select candidate into v_next
  from generate_series(1, 90) as candidate
  where not exists (
    select 1 from public.called_numbers cn
    where cn.game_id = p_game_id and cn.number = candidate
  )
  order by random()
  limit 1;

  if v_next is null then
    update public.games set status = 'finished', updated_at = now() where id = p_game_id;
    return jsonb_build_object('drawn', false, 'finished', true);
  end if;

  insert into public.called_numbers(game_id, number, order_index)
  values (p_game_id, v_next, v_order);

  if v_order = 90 then
    update public.games set status = 'finished', updated_at = now() where id = p_game_id;
  end if;

  return jsonb_build_object('drawn', true, 'number', v_next, 'finished', v_order = 90);
end;
$$;

revoke all on function public.draw_next_number(uuid) from public;
grant execute on function public.draw_next_number(uuid) to authenticated;

create or replace function public.assign_housie_ticket(
  p_game_id uuid,
  p_ticket_number integer,
  p_player_name text,
  p_numbers jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_game public.games%rowtype;
  v_ticket public.tickets%rowtype;
begin
  if not public.is_housie_admin() then
    raise exception 'Only an authorized administrator can assign tickets.';
  end if;

  select * into v_game
  from public.games
  where id = p_game_id and created_by = auth.uid();

  if not found then
    raise exception 'Game not found or it belongs to another administrator.';
  end if;

  if v_game.status = 'finished' then
    raise exception 'Tickets cannot be assigned to a completed game.';
  end if;

  if p_ticket_number is null or p_ticket_number < 1 or p_ticket_number > v_game.ticket_limit then
    raise exception 'Ticket number must be between 1 and % for this game.', v_game.ticket_limit;
  end if;

  if p_player_name is null or char_length(trim(p_player_name)) < 1 or char_length(trim(p_player_name)) > 60 then
    raise exception 'Player name must contain between 1 and 60 characters.';
  end if;

  if jsonb_typeof(p_numbers) <> 'array' or jsonb_array_length(p_numbers) <> 3 then
    raise exception 'Invalid ticket layout.';
  end if;

  insert into public.tickets(game_id, ticket_number, player_name, numbers)
  values (p_game_id, p_ticket_number, trim(p_player_name), p_numbers)
  returning * into v_ticket;

  return jsonb_build_object(
    'id', v_ticket.id,
    'game_id', v_ticket.game_id,
    'ticket_number', v_ticket.ticket_number,
    'player_name', v_ticket.player_name,
    'numbers', v_ticket.numbers
  );
exception
  when unique_violation then
    raise exception 'Ticket number % is already assigned in this room.', p_ticket_number;
end;
$$;

revoke all on function public.assign_housie_ticket(uuid, integer, text, jsonb) from public;
grant execute on function public.assign_housie_ticket(uuid, integer, text, jsonb) to authenticated;

-- Supabase Realtime needs these tables in the publication for connected clients.
do $$
begin
  alter publication supabase_realtime add table public.games;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.tickets;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.called_numbers;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.winners;
exception when duplicate_object then null;
end $$;
