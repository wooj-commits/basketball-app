-- Basketball / Hoops Labs — run this in a dedicated Supabase project (not Work Bench).
--
-- 1. Create a new project at https://supabase.com
-- 2. Authentication → Providers → enable Email (Hoops: real email + 4-digit PIN as derived password)
-- 3. Email templates: include the one-time code for “Reset PIN” (signInWithOtp + verifyOtp in the app)
-- 4. API env: BASKETBALL_SUPABASE_URL + BASKETBALL_SUPABASE_SERVICE_ROLE_KEY (pin-register) + BASKETBALL_SUPABASE_ANON_KEY (GET /api/labs/basketball/public-config if no VITE_BASKETBALL_* at build); public Email sign-ups can stay off
-- 5. Paste and run this script in SQL Editor
--
-- Row Level Security: each row has user_id = auth.uid(); users only see their own games.

create extension if not exists "pgcrypto";

create table if not exists public.basketball_games (
	id uuid primary key,
	user_id uuid not null references auth.users (id) on delete cascade,
	game_date date not null,
	my_team_score integer,
	opponent_score integer,
	points integer not null default 0,
	rebounds integer not null default 0,
	assists integer not null default 0,
	steals integer not null default 0,
	blocks integer not null default 0,
	turnovers integer not null default 0,
	minutes integer not null default 0,
	shots_made integer not null default 0,
	shots_attempted integer not null default 0,
	threes_made integer not null default 0,
	threes_attempted integer not null default 0,
	free_throws_made integer not null default 0,
	free_throws_attempted integer not null default 0,
	teammates text not null default '',
	notes text not null default '',
	result text not null default '' check (result in ('', 'W', 'L')),
	created_at timestamptz not null default now(),
	updated_at timestamptz not null default now()
);

create index if not exists basketball_games_user_id_game_date_idx
	on public.basketball_games (user_id, game_date desc);

alter table public.basketball_games enable row level security;

create policy "basketball_games_select_own"
	on public.basketball_games for select
	using (auth.uid() = user_id);

create policy "basketball_games_insert_own"
	on public.basketball_games for insert
	with check (auth.uid() = user_id);

create policy "basketball_games_update_own"
	on public.basketball_games for update
	using (auth.uid() = user_id)
	with check (auth.uid() = user_id);

create policy "basketball_games_delete_own"
	on public.basketball_games for delete
	using (auth.uid() = user_id);
