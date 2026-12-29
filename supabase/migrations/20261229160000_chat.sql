-- Step 5. Chat between two sides: a person and the admins, a customer and the assigned supplier or driver, a supplier
-- and their own driver. Images, read marks, unread numbers and live updates.
-- docs/STEPS-3-7.md explains how to apply and undo this.

create type public.chat_kind as enum (
  'support', 'customer_supplier', 'customer_driver', 'supplier_driver',
  -- The former group chat of a booking. No new ones; only admins can still read old ones.
  'booking'
);

alter table public.conversations
  add column kind public.chat_kind,
  add column supplier_id uuid references public.suppliers (id) on delete cascade,
  add column driver_id uuid references public.drivers (id) on delete cascade;
update public.conversations
  set kind = case when support_user_id is null then 'booking'::public.chat_kind else 'support' end;
alter table public.conversations
  alter column kind set not null,
  drop constraint conversations_booking_or_support,
  drop constraint conversations_booking_id_key,
  add constraint conversations_sides check (case kind
    when 'support' then support_user_id is not null and num_nonnulls(booking_id, supplier_id, driver_id) = 0
    when 'booking' then booking_id is not null and num_nonnulls(support_user_id, supplier_id, driver_id) = 0
    when 'customer_supplier' then
      num_nonnulls(booking_id, supplier_id) = 2 and num_nonnulls(support_user_id, driver_id) = 0
    when 'customer_driver' then
      num_nonnulls(booking_id, driver_id) = 2 and num_nonnulls(support_user_id, supplier_id) = 0
    when 'supplier_driver' then
      num_nonnulls(supplier_id, driver_id) = 2 and num_nonnulls(support_user_id, booking_id) = 0
  end);
-- After a booking moves to someone else, the customer gets a new chat with them. The old one stays private.
create unique index conversations_one_for_each_pair_key
  on public.conversations (kind, booking_id, supplier_id, driver_id) nulls not distinct
  where kind <> 'support';
create index conversations_booking_id_idx on public.conversations (booking_id);
create index conversations_supplier_id_idx on public.conversations (supplier_id);
create index conversations_driver_id_idx on public.conversations (driver_id);

alter table public.messages
  -- Made by the app for each message, so that a retry does not send it twice.
  add column client_id uuid not null default gen_random_uuid(),
  add column image_path text,
  add constraint messages_client_id_key unique (conversation_id, sender_id, client_id),
  drop constraint messages_body_length,
  add constraint messages_body_length check (
    char_length(body) <= 2000 and (char_length(btrim(body)) >= 1 or (body = '' and image_path is not null))
  ),
  add constraint messages_image_folder check (starts_with(image_path, conversation_id || '/' || sender_id || '/'));

-- Until when each person has read each chat.
create table public.conversation_reads (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  read_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (conversation_id, profile_id)
);
create index conversation_reads_profile_id_idx on public.conversation_reads (profile_id);
alter table public.conversation_reads enable row level security;
revoke all on public.conversation_reads from anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Who is in a chat
-- ---------------------------------------------------------------------------------------------

-- Every chat the person is a side of. A supplier or driver loses it together with the booking.
create function private.my_conversation_ids()
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select c.id
  from public.conversations c
  left join public.bookings b on b.id = c.booking_id
  where case c.kind
    when 'support' then c.support_user_id = (select private.active_user_id()) or (select private.is_admin())
    when 'supplier_driver' then
      c.supplier_id = (select private.my_supplier_id()) or c.driver_id = (select private.my_driver_id())
    when 'customer_supplier' then
      b.customer_id = (select private.active_user_id())
      or (
        c.supplier_id = (select private.my_supplier_id())
        and c.booking_id in (select private.my_assigned_booking_ids())
      )
    when 'customer_driver' then
      b.customer_id = (select private.active_user_id())
      or (
        c.driver_id = (select private.my_driver_id())
        and c.booking_id in (select private.my_assigned_booking_ids())
      )
    else (select private.is_admin())
  end;
$$;

-- The chat about a booking is open while the booking is, and only with the supplier or driver who has it now.
create function private.is_chat_open(p_conversation_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.conversations c
    left join public.bookings b on b.id = c.booking_id
    left join public.booking_assignments a on a.booking_id = c.booking_id and a.ended_at is null
    left join public.drivers d on d.id = c.driver_id
    where c.id = p_conversation_id
      and case c.kind
        when 'support' then true
        when 'supplier_driver' then d.is_active and d.supplier_id = c.supplier_id
        when 'customer_supplier' then b.status in ('assigned', 'on_trip') and a.supplier_id = c.supplier_id
        when 'customer_driver' then b.status in ('assigned', 'on_trip') and a.driver_id = c.driver_id
        else false
      end
  );
$$;

-- An answer of nothing means that the person may not have this chat.
create function private.open_chat(p_kind public.chat_kind, p_booking_id uuid, p_person_id uuid)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := private.active_user_id();
  v_row public.conversations;
  v_id uuid;
begin
  v_row.kind := p_kind;
  if p_kind = 'support' then
    -- Admins open the support chat of a person, everyone else their own.
    if private.is_admin() then
      select id into v_row.support_user_id from public.profiles where id = p_person_id;
    elsif p_person_id is null or p_person_id = v_me then
      v_row.support_user_id := v_me;
    end if;
    if v_row.support_user_id is null then
      raise sqlstate 'PT404' using message = 'No such chat';
    end if;
  elsif p_kind = 'supplier_driver' then
    -- "p_person_id" is the driver. A driver leaves it empty.
    select d.supplier_id, d.id into v_row.supplier_id, v_row.driver_id
    from public.drivers d
    where d.is_active
      and d.profile_id is not null
      and (
        (d.id = p_person_id and d.supplier_id = private.my_supplier_id())
        or (d.id = private.my_driver_id() and p_person_id is null)
      );
    if not found then
      raise sqlstate 'PT404' using message = 'No such chat';
    end if;
  elsif p_kind in ('customer_supplier', 'customer_driver') then
    select
      b.id,
      case when p_kind = 'customer_supplier' then a.supplier_id end,
      case when p_kind = 'customer_driver' then a.driver_id end
    into v_row.booking_id, v_row.supplier_id, v_row.driver_id
    from public.bookings b
    join public.booking_assignments a on a.booking_id = b.id and a.ended_at is null
    left join public.drivers d on d.id = a.driver_id
    where b.id = p_booking_id
      and b.status in ('assigned', 'on_trip')
      -- A driver without a login could not read it.
      and (p_kind = 'customer_supplier' or d.profile_id is not null)
      and (
        b.customer_id = v_me
        or (p_kind = 'customer_supplier' and a.supplier_id = private.my_supplier_id())
        or (p_kind = 'customer_driver' and a.driver_id = private.my_driver_id())
      );
    if not found then
      raise sqlstate 'PT404' using message = 'No such chat';
    end if;
  else
    raise sqlstate 'PT404' using message = 'No such chat';
  end if;

  insert into public.conversations (kind, booking_id, support_user_id, supplier_id, driver_id)
  values (v_row.kind, v_row.booking_id, v_row.support_user_id, v_row.supplier_id, v_row.driver_id)
  on conflict do nothing;
  select id into v_id from public.conversations c
  where c.kind = v_row.kind
    and c.booking_id is not distinct from v_row.booking_id
    and c.support_user_id is not distinct from v_row.support_user_id
    and c.supplier_id is not distinct from v_row.supplier_id
    and c.driver_id is not distinct from v_row.driver_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Access rules
-- ---------------------------------------------------------------------------------------------

-- Chats are opened with open_chat, which checks both sides.
revoke insert (booking_id, support_user_id) on public.conversations from authenticated;
drop policy "Open own support chat and chats of bookings you can see" on public.conversations;
drop policy "Read own support chat and chats of bookings you can see" on public.conversations;
create policy "Read the chats you are in"
on public.conversations for select to authenticated
using (id in (select private.my_conversation_ids()));

grant insert (client_id, image_path) on public.messages to authenticated;
drop policy "Read messages in chats you can see" on public.messages;
create policy "Read messages in the chats you are in"
on public.messages for select to authenticated
using (conversation_id in (select private.my_conversation_ids()));

drop policy "Send as yourself, in open chats you can see" on public.messages;
create policy "Send as yourself, in open chats you are in"
on public.messages for insert to authenticated
with check (
  sender_id = (select auth.uid())
  and conversation_id in (select private.my_conversation_ids())
  and private.is_chat_open(conversation_id)
);

grant select on public.conversation_reads to authenticated;
create policy "See who has read the chats you are in"
on public.conversation_reads for select to authenticated
using (conversation_id in (select private.my_conversation_ids()));

-- ---------------------------------------------------------------------------------------------
-- Sending and reading
-- ---------------------------------------------------------------------------------------------

create function private.guard_message()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  -- The access rules refuse a message in the name of someone else. They run after this.
  if auth.uid() is distinct from new.sender_id then
    return new;
  end if;
  -- The app cannot choose the time.
  new.created_at := clock_timestamp();
  perform pg_advisory_xact_lock(hashtextextended('message:' || new.sender_id, 0));
  if (
    select count(*) from public.messages
    where sender_id = new.sender_id and created_at > now() - interval '1 minute'
  ) >= 30 then
    raise sqlstate 'PT429' using message = 'Too many messages. Please wait a minute';
  end if;
  if new.image_path is not null and not exists (
    select 1 from storage.objects where bucket_id = 'chat-images' and name = new.image_path
  ) then
    raise sqlstate 'PT400' using message = 'The image was not uploaded';
  end if;
  return new;
end;
$$;
create trigger guard_message before insert on public.messages
  for each row execute function private.guard_message();
create index messages_sender_time_idx on public.messages (sender_id, created_at);

create function private.mark_chat_read(p_conversation_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_conversation_id not in (select private.my_conversation_ids()) then
    raise sqlstate 'PT404' using message = 'No such chat';
  end if;
  insert into public.conversation_reads (conversation_id, profile_id, read_at)
  values (p_conversation_id, auth.uid(), clock_timestamp())
  on conflict (conversation_id, profile_id) do update set read_at = excluded.read_at;
end;
$$;

-- The list of chats, the latest message first. "title" is the other side. Names of customers follow the same rule as
-- in trip_details: only while the booking is open. "p_id" asks for one chat, also when it has no message yet.
create function private.my_chats(p_before timestamptz, p_size integer, p_id uuid)
returns table (
  id uuid, kind public.chat_kind, booking_id uuid, booking_number bigint, title text, received boolean,
  last_body text, last_is_image boolean, last_is_mine boolean, last_at timestamptz, unread bigint, is_open boolean,
  others_read_at timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  with me as (
    select private.active_user_id() as id, private.is_admin() as is_admin, private.my_supplier_id() as supplier_id
  )
  select
    c.id, c.kind, c.booking_id, b.booking_number,
    case c.kind
      when 'support' then case
        when c.support_user_id = me.id then 'Shri Shyam Taxi Support'
        else coalesce(person.full_name, person.phone)
      end
      when 'supplier_driver' then case when c.supplier_id = me.supplier_id then d.full_name else s.business_name end
      when 'booking' then 'Booking'
      else case
        when b.customer_id = me.id then coalesce(s.business_name, d.full_name)
        when b.status in ('assigned', 'on_trip') then coalesce(customer.full_name, 'Customer')
        else 'Customer'
      end
    end,
    case c.kind when 'support' then c.support_user_id <> me.id else b.customer_id is distinct from me.id end,
    m.body, m.image_path is not null, m.sender_id is not distinct from me.id, m.created_at,
    case when c.kind = 'booking' then 0 else (
      select count(*) from (
        select 1 from public.messages u
        where u.conversation_id = c.id
          and u.sender_id is distinct from me.id
          and u.created_at > coalesce(mine.read_at, '-infinity')
          -- Any admin may answer support, so what another admin wrote is not news.
          and (c.kind <> 'support' or c.support_user_id = me.id or u.sender_id = c.support_user_id)
        limit 100
      ) as unread
    ) end,
    private.is_chat_open(c.id),
    (
      select max(r.read_at) from public.conversation_reads r
      where r.conversation_id = c.id and r.profile_id <> me.id
        and (c.kind <> 'support' or c.support_user_id = me.id or r.profile_id = c.support_user_id)
    )
  from me
  join public.conversations c on c.id in (select private.my_conversation_ids())
  left join public.bookings b on b.id = c.booking_id
  left join public.profiles customer on customer.id = b.customer_id
  left join public.profiles person on person.id = c.support_user_id
  left join public.suppliers s on s.id = c.supplier_id
  left join public.drivers d on d.id = c.driver_id
  left join public.conversation_reads mine on mine.conversation_id = c.id and mine.profile_id = me.id
  left join lateral (
    select * from public.messages where conversation_id = c.id order by created_at desc, id desc limit 1
  ) m on true
  where case when p_id is null
    then m.id is not null and (p_before is null or m.created_at < p_before)
    else c.id = p_id
  end
  order by m.created_at desc
  limit least(greatest(coalesce(p_size, 30), 1), 100);
$$;

-- ---------------------------------------------------------------------------------------------
-- Images: "<chat>/<sender>/<name>" in a private bucket. The bucket refuses other types and more than 5 MB.
-- ---------------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-images', 'chat-images', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create function private.may_add_chat_image(p_name text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select split_part(p_name, '/', 2) = private.active_user_id()::text
    and exists (
      select 1 from private.my_conversation_ids() as mine (id)
      where mine.id::text = split_part(p_name, '/', 1) and private.is_chat_open(mine.id)
    );
$$;

create policy "See images in the chats you are in"
on storage.objects for select to authenticated
using (
  bucket_id = 'chat-images'
  and split_part(name, '/', 1) in (select mine.id::text from private.my_conversation_ids() as mine (id))
);
create policy "Add images to open chats you are in"
on storage.objects for insert to authenticated
with check (bucket_id = 'chat-images' and private.may_add_chat_image(name));

-- New messages arrive at once. The rule for reading applies there as well.
alter publication supabase_realtime add table public.messages, public.conversation_reads;

-- ---------------------------------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------------------------------

revoke all on function
  private.my_conversation_ids, private.is_chat_open, private.open_chat, private.guard_message,
  private.mark_chat_read, private.my_chats, private.may_add_chat_image
from public, anon, authenticated, service_role;
grant execute on function
  private.my_conversation_ids, private.is_chat_open, private.open_chat, private.mark_chat_read, private.my_chats,
  private.may_add_chat_image
to authenticated;

create function public.open_chat(kind public.chat_kind, booking_id uuid default null, person_id uuid default null)
returns uuid language sql set search_path = ''
as $$ select private.open_chat(kind, booking_id, person_id); $$;

create function public.mark_chat_read(conversation_id uuid)
returns void language sql set search_path = ''
as $$ select private.mark_chat_read(conversation_id); $$;

create function public.my_chats(
  before timestamptz default null, size integer default 30, conversation_id uuid default null
)
returns table (
  id uuid, kind public.chat_kind, booking_id uuid, booking_number bigint, title text, received boolean,
  last_body text, last_is_image boolean, last_is_mine boolean, last_at timestamptz, unread bigint, is_open boolean,
  others_read_at timestamptz
)
language sql stable set search_path = ''
as $$ select * from private.my_chats(before, size, conversation_id); $$;

revoke all on function public.open_chat, public.mark_chat_read, public.my_chats
from public, anon, authenticated, service_role;
grant execute on function public.open_chat, public.mark_chat_read, public.my_chats to authenticated;
