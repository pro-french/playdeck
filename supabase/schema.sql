-- PlayDeck Online Schema for Supabase (Postgres + Auth + Realtime)
-- Paste this into Supabase Dashboard > SQL Editor and click Run.

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text not null,
  accent text not null default '#C63D2B',
  rating integer not null default 1000,
  wins integer not null default 0,
  losses integer not null default 0,
  draws integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  game_id text not null,
  player_a uuid references public.profiles(id) on delete set null,
  player_b uuid references public.profiles(id) on delete set null,
  winner text not null check (winner in ('a', 'b', 'draw')),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.matches enable row level security;

-- Everyone can read the global leaderboard
create policy "Profiles are viewable by everyone"
  on public.profiles for select
  using (true);

create policy "Users can insert their own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "Users can update their own profile"
  on public.profiles for update
  using (auth.uid() = id);

create policy "Matches are viewable by everyone"
  on public.matches for select
  using (true);

create policy "Authenticated users can record matches"
  on public.matches for insert
  with check (auth.uid() = player_a or auth.uid() = player_b);

create or replace view public.leaderboard as
  select
    id,
    display_name,
    accent,
    rating,
    wins,
    losses,
    draws,
    case
      when (wins + losses + draws) > 0
      then round((wins::numeric / (wins + losses + draws)) * 100)
      else 0
    end as win_rate
  from public.profiles
  order by rating desc, wins desc, display_name asc;

create or replace view public.weekly_leaderboard as
  select
    p.id,
    p.display_name,
    p.accent,
    count(m.id) filter (
      where (m.player_a = p.id and m.winner = 'a')
         or (m.player_b = p.id and m.winner = 'b')
    ) as weekly_wins,
    count(m.id) filter (
      where (m.player_a = p.id and m.winner = 'b')
         or (m.player_b = p.id and m.winner = 'a')
    ) as weekly_losses,
    count(m.id) filter (
      where (m.player_a = p.id or m.player_b = p.id) and m.winner = 'draw'
    ) as weekly_draws,
    date_trunc('week', now() at time zone 'utc') as week_start_utc
  from public.profiles p
  left join public.matches m
    on (m.player_a = p.id or m.player_b = p.id)
   and m.created_at >= date_trunc('week', now() at time zone 'utc')
  group by p.id, p.display_name, p.accent
  order by weekly_wins desc, p.display_name asc;
