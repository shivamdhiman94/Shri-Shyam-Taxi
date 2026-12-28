-- 5 of 7. Notifications and chat.

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles (id) on delete cascade,
  booking_id uuid references public.bookings (id) on delete cascade,
  title text not null,
  body text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint notifications_title_length check (char_length(btrim(title)) between 1 and 120),
  constraint notifications_body_length check (char_length(btrim(body)) between 1 and 500)
);

create index notifications_recipient_id_idx on public.notifications (recipient_id, created_at desc);
create index notifications_booking_id_idx on public.notifications (booking_id);

-- One row per phone. When someone else signs in on the same phone the row moves to them, so the
-- previous person's notifications stop going to it.
create table public.push_tokens (
  token text primary key,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  platform public.device_platform not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint push_tokens_token_length check (char_length(token) between 10 and 300)
);

create index push_tokens_profile_id_idx on public.push_tokens (profile_id);

-- A chat belongs either to one booking or to one person's support thread.
-- There is no member list to keep up to date: whoever can see the booking can see its chat.
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid unique references public.bookings (id) on delete restrict,
  support_user_id uuid unique references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint conversations_booking_or_support check (num_nonnulls(booking_id, support_user_id) = 1)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid default auth.uid() references public.profiles (id) on delete set null,
  body text not null,
  created_at timestamptz not null default now(),
  constraint messages_body_length check (char_length(btrim(body)) between 1 and 2000)
);

create index messages_conversation_id_idx on public.messages (conversation_id, created_at);
create index messages_sender_id_idx on public.messages (sender_id);

create trigger set_updated_at before update on public.push_tokens
  for each row execute function private.set_updated_at();

alter table public.notifications enable row level security;
alter table public.push_tokens enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
revoke all on public.notifications, public.push_tokens, public.conversations, public.messages
  from anon, authenticated;
