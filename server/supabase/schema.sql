-- Mimbar on Supabase. Run once in the SQL editor of a new project (operator), then set SUPABASE_URL,
-- SUPABASE_ANON_KEY (vars) and SUPABASE_SERVICE_KEY (secret) on the Worker.
--
-- Money is NOT here: stakes, bets, votes and results are on Solana (program/mimbar). This holds the show content
-- (speeches, questions, the host's reasons), topics, the private ElevenLabs voice ids, and short-lived keys.

create table if not exists shows (
  room        text primary key,          -- the Room PDA address
  phase       text not null,
  version     integer not null,          -- compare-and-set: a write lands only on the version it read
  topic_id    text,
  data        jsonb not null,            -- the whole show (server/src/types.ts Show); never holds a voice id
  updated_at  timestamptz not null default now()
);
create index if not exists shows_phase on shows (phase, updated_at desc);

create table if not exists topics (
  id          text primary key,
  text        text not null,
  official    boolean not null default false,
  day         date not null,
  hash        text not null,             -- sha256 of text, what create_room puts on-chain
  created_at  timestamptz not null default now()
);
create index if not exists topics_day on topics (day, official);

-- One voice per wallet. voice_id is the ElevenLabs id and is private: the chain only has its sha256.
create table if not exists voices (
  wallet      text primary key,
  voice_id    text not null,
  kind        text not null check (kind in ('clone', 'designed')),
  name        text not null,
  description text not null default '',
  created_at  timestamptz not null default now()
);

-- Sign-in nonces, sessions, faucet limits, Byte runs.
create table if not exists kv (
  key         text primary key,
  value       text not null,
  expires_at  timestamptz not null
);

-- Row level security: the browser (anon key) may READ shows and topics, for the watch page's Realtime feed.
-- Everything else, and every write, is the server's service key only.
alter table shows  enable row level security;
alter table topics enable row level security;
alter table voices enable row level security;
alter table kv     enable row level security;
drop policy if exists "shows are public" on shows;
create policy "shows are public" on shows for select to anon using (true);
drop policy if exists "topics are public" on topics;
create policy "topics are public" on topics for select to anon using (true);

-- Realtime: the stage and the app follow a show live.
alter publication supabase_realtime add table shows;

-- Speech audio, public to read (the stage plays it).
insert into storage.buckets (id, name, public) values ('speeches', 'speeches', true) on conflict (id) do nothing;
