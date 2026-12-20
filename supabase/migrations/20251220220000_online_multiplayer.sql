-- Profiles (display names)
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  created_at timestamptz not null default now()
);

-- Rooms identified by short codes
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique,
  created_by uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'waiting' check (status in ('waiting', 'playing', 'closed')),
  created_at timestamptz not null default now()
);

create index if not exists rooms_room_code_idx on public.rooms (room_code);

create table if not exists public.room_members (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  player_mark text check (player_mark in ('X', 'O')),
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

-- One active match per room (synced via Realtime)
create table if not exists public.active_games (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null unique references public.rooms (id) on delete cascade,
  player_x uuid not null references public.profiles (id),
  player_o uuid not null references public.profiles (id),
  state jsonb not null,
  status text not null default 'playing' check (status in ('playing', 'finished')),
  winner text check (winner in ('X', 'O', 'draw')),
  move_count int not null default 0,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id)
);

create table if not exists public.game_history (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms (id) on delete cascade,
  active_game_id uuid references public.active_games (id) on delete set null,
  player_x uuid not null references public.profiles (id),
  player_o uuid not null references public.profiles (id),
  winner text not null check (winner in ('X', 'O', 'draw')),
  move_count int not null default 0,
  finished_at timestamptz not null default now()
);

create index if not exists game_history_room_idx on public.game_history (room_id, finished_at desc);

-- Per-room head-to-head stats
create table if not exists public.room_leaderboard (
  room_id uuid not null references public.rooms (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  wins int not null default 0,
  losses int not null default 0,
  draws int not null default 0,
  primary key (room_id, user_id)
);

-- Auto-create profile on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1))
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Room code generator
create or replace function public.generate_room_code()
returns text
language plpgsql
as $$
declare
  chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  result text := '';
  i int;
begin
  for i in 1..6 loop
    result := result || substr(chars, floor(random() * length(chars) + 1)::int, 1);
  end loop;
  return result;
end;
$$;

create or replace function public.empty_game_state()
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'boards', (select jsonb_agg(jsonb_build_array(null, null, null, null, null, null, null, null, null)) from generate_series(1, 9)),
    'boardResults', jsonb_build_array(null, null, null, null, null, null, null, null, null),
    'current', 'X',
    'requiredBoard', null,
    'winner', null
  );
$$;

-- Create room; caller becomes member (X when game starts)
create or replace function public.create_room()
returns table (room_id uuid, room_code text)
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  code text;
  rid uuid;
  tries int := 0;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  loop
    code := public.generate_room_code();
    begin
      insert into public.rooms (room_code, created_by)
      values (code, uid)
      returning id into rid;
      exit;
    exception when unique_violation then
      tries := tries + 1;
      if tries > 20 then
        raise exception 'Could not generate room code';
      end if;
    end;
  end loop;

  insert into public.room_members (room_id, user_id)
  values (rid, uid);

  return query select rid, code;
end;
$$;

create or replace function public.join_room(p_room_code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  rid uuid;
  member_count int;
  marks_taken int;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select id into rid
  from public.rooms
  where upper(room_code) = upper(trim(p_room_code))
    and status in ('waiting', 'playing');

  if rid is null then
    raise exception 'Room not found or closed';
  end if;

  if exists (select 1 from public.room_members where room_id = rid and user_id = uid) then
    return rid;
  end if;

  select count(*) into member_count from public.room_members where room_id = rid;
  if member_count >= 2 then
    raise exception 'Room is full';
  end if;

  insert into public.room_members (room_id, user_id) values (rid, uid);

  select count(*) into member_count from public.room_members where room_id = rid;
  if member_count = 2 then
    update public.rooms set status = 'playing' where id = rid;
    perform public.start_active_game(rid);
  end if;

  return rid;
end;
$$;

-- Apply move validated in DB (mirrors js/engine.js)
create or replace function public.ultimate_apply_move(p_state jsonb, p_board int, p_cell int)
returns jsonb
language plpgsql
immutable
as $$
declare
  boards jsonb := p_state->'boards';
  results jsonb := p_state->'boardResults';
  current_player text := p_state->>'current';
  required_board int;
  winner text := p_state->>'winner';
  req_raw jsonb := p_state->'requiredBoard';
  player text;
  mini jsonb;
  cell_val text;
  mini_outcome text;
  lines int[][] := array[
    array[0,1,2], array[3,4,5], array[6,7,8],
    array[0,3,6], array[1,4,7], array[2,5,8],
    array[0,4,8], array[2,4,6]
  ];
  line int[];
  a int; b int; c int;
  va text; vb text; vc text;
  all_done boolean;
  i int;
  j int;
  legal_boards int[] := array[]::int[];
  b_idx int;
  rb int;
  board_status text;
  meta_winner text;
begin
  if winner is not null then
    raise exception 'Game already finished';
  end if;
  if p_board < 0 or p_board > 8 or p_cell < 0 or p_cell > 8 then
    raise exception 'Invalid board or cell';
  end if;

  if req_raw is null or req_raw = 'null'::jsonb then
    required_board := null;
  else
    required_board := (p_state->>'requiredBoard')::int;
  end if;

  if required_board is not null then
    mini := boards->required_board;
    board_status := results->>required_board;
    if board_status is null and not (
      select bool_and(x is not null) from jsonb_array_elements_text(mini) as t(x)
    ) then
      legal_boards := array_append(legal_boards, required_board);
    end if;
  end if;
  if array_length(legal_boards, 1) is null then
    for b_idx in 0..8 loop
      mini := boards->b_idx;
      board_status := results->>b_idx;
      if board_status is null and not (
        select bool_and(x is not null) from jsonb_array_elements_text(mini) as t(x)
      ) then
        legal_boards := array_append(legal_boards, b_idx);
      end if;
    end loop;
  end if;

  if not (p_board = any (legal_boards)) then
    raise exception 'Illegal board';
  end if;

  cell_val := boards->p_board->>p_cell;
  if cell_val is not null then
    raise exception 'Cell occupied';
  end if;

  player := current_player;
  boards := jsonb_set(boards, array[p_board::text, p_cell::text], to_jsonb(player), true);

  mini := boards->p_board;
  mini_outcome := results->>p_board;
  if mini_outcome is null then
    foreach line slice 1 in array lines loop
      a := line[1]; b := line[2]; c := line[3];
      va := mini->>a; vb := mini->>b; vc := mini->>c;
      if va is not null and va = vb and vb = vc then
        mini_outcome := va;
        exit;
      end if;
    end loop;
    if mini_outcome is null and (select bool_and(x is not null) from jsonb_array_elements_text(mini) as t(x)) then
      mini_outcome := 'draw';
    end if;
    if mini_outcome is not null then
      results := jsonb_set(results, array[p_board::text], to_jsonb(mini_outcome), true);
    end if;
  end if;

  meta_winner := null;
  foreach line slice 1 in array lines loop
    a := line[1]; b := line[2]; c := line[3];
    va := results->>a; vb := results->>b; vc := results->>c;
    if va is not null and va <> 'draw' and va = vb and vb = vc then
      meta_winner := va;
      exit;
    end if;
  end loop;
  if meta_winner is null then
    all_done := true;
    for i in 0..8 loop
      if results->>i is null then
        all_done := false;
        exit;
      end if;
    end loop;
    if all_done then
      meta_winner := 'draw';
    end if;
  end if;

  required_board := p_cell;
  if meta_winner is not null then
    required_board := null;
    winner := meta_winner;
    current_player := player;
  else
    rb := p_cell;
    mini := boards->rb;
    board_status := results->>rb;
    if board_status is not null or (
      select bool_and(x is not null) from jsonb_array_elements_text(mini) as t(x)
    ) then
      required_board := null;
    end if;
    current_player := case when player = 'X' then 'O' else 'X' end;
    winner := null;
  end if;

  return jsonb_build_object(
    'boards', boards,
    'boardResults', results,
    'current', current_player,
    'requiredBoard', required_board,
    'winner', winner
  );
end;
$$;

create or replace function public.start_active_game(p_room_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  gid uuid;
  px uuid;
  po uuid;
begin
  if exists (select 1 from public.active_games where room_id = p_room_id and status = 'playing') then
    select id into gid from public.active_games where room_id = p_room_id;
    return gid;
  end if;

  select user_id into px from public.room_members where room_id = p_room_id order by joined_at asc limit 1;
  select user_id into po from public.room_members where room_id = p_room_id order by joined_at asc offset 1 limit 1;

  update public.room_members set player_mark = 'X' where room_id = p_room_id and user_id = px;
  update public.room_members set player_mark = 'O' where room_id = p_room_id and user_id = po;

  insert into public.active_games (room_id, player_x, player_o, state, updated_by)
  values (p_room_id, px, po, public.empty_game_state(), px)
  returning id into gid;

  return gid;
end;
$$;

create or replace function public.play_move(p_room_id uuid, p_board int, p_cell int)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  ag public.active_games%rowtype;
  mark text;
  new_state jsonb;
  w text;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into ag from public.active_games where room_id = p_room_id and status = 'playing' for update;
  if not found then
    raise exception 'No active game';
  end if;

  if uid = ag.player_x then mark := 'X';
  elsif uid = ag.player_o then mark := 'O';
  else raise exception 'Not a player in this game';
  end if;

  if (ag.state->>'current') <> mark then
    raise exception 'Not your turn';
  end if;

  new_state := public.ultimate_apply_move(ag.state, p_board, p_cell);
  w := new_state->>'winner';

  update public.active_games
  set state = new_state,
      move_count = move_count + 1,
      updated_at = now(),
      updated_by = uid,
      status = case when w is not null then 'finished' else 'playing' end,
      winner = w
  where id = ag.id;

  if w is not null then
    insert into public.game_history (room_id, active_game_id, player_x, player_o, winner, move_count)
    values (p_room_id, ag.id, ag.player_x, ag.player_o, w, ag.move_count + 1);

    perform public.bump_leaderboard(p_room_id, ag.player_x, ag.player_o, w);
  end if;

  return new_state;
end;
$$;

create or replace function public.bump_leaderboard(p_room_id uuid, p_px uuid, p_po uuid, p_winner text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.room_leaderboard (room_id, user_id, wins, losses, draws)
  values (p_room_id, p_px, 0, 0, 0), (p_room_id, p_po, 0, 0, 0)
  on conflict do nothing;

  if p_winner = 'draw' then
    update public.room_leaderboard set draws = draws + 1 where room_id = p_room_id and user_id in (p_px, p_po);
  elsif p_winner = 'X' then
    update public.room_leaderboard set wins = wins + 1 where room_id = p_room_id and user_id = p_px;
    update public.room_leaderboard set losses = losses + 1 where room_id = p_room_id and user_id = p_po;
  else
    update public.room_leaderboard set wins = wins + 1 where room_id = p_room_id and user_id = p_po;
    update public.room_leaderboard set losses = losses + 1 where room_id = p_room_id and user_id = p_px;
  end if;
end;
$$;

create or replace function public.request_rematch(p_room_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  ag public.active_games%rowtype;
  gid uuid;
begin
  if uid is null then raise exception 'Not authenticated'; end if;
  if not exists (select 1 from public.room_members where room_id = p_room_id and user_id = uid) then
    raise exception 'Not in room';
  end if;

  select * into ag from public.active_games where room_id = p_room_id;
  if found and ag.status = 'playing' then
    raise exception 'Game still in progress';
  end if;

  delete from public.active_games where room_id = p_room_id;
  return public.start_active_game(p_room_id);
end;
$$;

-- RLS
alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.active_games enable row level security;
alter table public.game_history enable row level security;
alter table public.room_leaderboard enable row level security;

create policy "profiles read" on public.profiles for select to authenticated using (true);
create policy "profiles update own" on public.profiles for update to authenticated using (auth.uid() = id);

create policy "rooms read members" on public.rooms for select to authenticated using (
  exists (select 1 from public.room_members m where m.room_id = rooms.id and m.user_id = auth.uid())
  or created_by = auth.uid()
);

create policy "room_members read" on public.room_members for select to authenticated using (
  exists (select 1 from public.room_members m where m.room_id = room_members.room_id and m.user_id = auth.uid())
);

create policy "active_games read members" on public.active_games for select to authenticated using (
  exists (select 1 from public.room_members m where m.room_id = active_games.room_id and m.user_id = auth.uid())
);

create policy "game_history read members" on public.game_history for select to authenticated using (
  exists (select 1 from public.room_members m where m.room_id = game_history.room_id and m.user_id = auth.uid())
);

create policy "leaderboard read members" on public.room_leaderboard for select to authenticated using (
  exists (select 1 from public.room_members m where m.room_id = room_leaderboard.room_id and m.user_id = auth.uid())
);

do $$ begin
  alter publication supabase_realtime add table public.active_games;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.room_members;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.game_history;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.room_leaderboard;
exception when duplicate_object then null; end $$;

grant usage on schema public to authenticated;
grant select on public.profiles to authenticated;
grant select on public.rooms to authenticated;
grant select on public.room_members to authenticated;
grant select on public.active_games to authenticated;
grant select on public.game_history to authenticated;
grant select on public.room_leaderboard to authenticated;

grant execute on function public.create_room() to authenticated;
grant execute on function public.join_room(text) to authenticated;
grant execute on function public.play_move(uuid, int, int) to authenticated;
grant execute on function public.request_rematch(uuid) to authenticated;