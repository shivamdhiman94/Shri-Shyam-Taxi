-- Step 6. Notifications: written by the database when something happens, once for each event, and a queue for the
-- server function "send-push". Texts never hold names, places, numbers of people or fares, because a phone shows them
-- while it is locked.
-- docs/STEPS-3-7.md explains how to apply and undo this.

alter table public.notifications
  add column kind text not null default 'general',
  add column conversation_id uuid references public.conversations (id) on delete cascade,
  -- Names the event. The same event is written only once for each person.
  add column event_key text,
  add constraint notifications_event_key_key unique (recipient_id, event_key),
  add constraint notifications_kind check (kind in ('general', 'booking', 'chat', 'admin'));
create index notifications_conversation_id_idx on public.notifications (conversation_id);

-- What a person wants to get on the phone. The list in the app always shows everything. No row means yes to all.
create table public.notification_settings (
  profile_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  bookings boolean not null default true,
  chat boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger set_updated_at before update on public.notification_settings
  for each row execute function private.set_updated_at();
alter table public.notification_settings enable row level security;
revoke all on public.notification_settings from anon, authenticated, service_role;
grant select, insert (profile_id, bookings, chat), update (bookings, chat)
  on public.notification_settings to authenticated;
create policy "Read own notification settings"
on public.notification_settings for select to authenticated
using (profile_id = (select private.active_user_id()));
create policy "Add own notification settings"
on public.notification_settings for insert to authenticated
with check (profile_id = (select private.active_user_id()));
create policy "Change own notification settings"
on public.notification_settings for update to authenticated
using (profile_id = (select private.active_user_id()))
with check (profile_id = (select private.active_user_id()));

-- ---------------------------------------------------------------------------------------------
-- The queue: one row for each notification and phone
-- ---------------------------------------------------------------------------------------------

create table private.push_jobs (
  id bigint generated always as identity primary key,
  notification_id uuid not null references public.notifications (id) on delete cascade,
  -- An invalid token is deleted, and its jobs with it.
  token text not null references public.push_tokens (token) on delete cascade,
  state text not null default 'waiting' check (state in ('waiting', 'sending', 'sent', 'checked', 'failed')),
  attempts smallint not null default 0,
  -- Expo's number for the message, to ask later whether it arrived.
  ticket text,
  changed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (notification_id, token)
);
create index push_jobs_token_idx on private.push_jobs (token);
create index push_jobs_state_idx on private.push_jobs (state, changed_at);
alter table private.push_jobs enable row level security;
revoke all on private.push_jobs from anon, authenticated, service_role;

create function private.queue_push()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into private.push_jobs (notification_id, token)
  select new.id, t.token
  from public.push_tokens t
  join public.profiles p on p.id = t.profile_id and p.status = 'active'
  left join public.notification_settings s on s.profile_id = t.profile_id
  where t.profile_id = new.recipient_id
    and case when new.kind = 'chat' then coalesce(s.chat, true) else coalesce(s.bookings, true) end;
  return null;
end;
$$;
create trigger queue_push after insert on public.notifications
  for each row execute function private.queue_push();

-- Takes the next jobs. A job is marked before it is sent, so two senders at the same time never send it twice, and
-- one that stops halfway loses a message instead of repeating it. The app still shows it in the list.
create function private.take_push_jobs(p_size integer)
returns table (
  id bigint, token text, title text, body text, kind text, booking_id uuid, conversation_id uuid, notification_id uuid
)
language sql security definer
set search_path = ''
as $$
  with taken as (
    update private.push_jobs j
    set state = 'sending', attempts = j.attempts + 1, changed_at = now()
    where j.id in (
      select w.id
      from private.push_jobs w
      where w.state = 'waiting' and w.created_at > now() - interval '1 hour'
      order by w.id
      limit least(greatest(coalesce(p_size, 100), 1), 100)
      for update skip locked
    )
    returning j.*
  )
  select x.id, x.token, n.title, n.body, n.kind, n.booking_id, n.conversation_id, n.id
  from taken x
  join public.notifications n on n.id = x.notification_id
  -- Someone else may have signed in on this phone meanwhile.
  join public.push_tokens t on t.token = x.token and t.profile_id = n.recipient_id
  where n.read_at is null;
$$;

create function private.finish_push_job(p_id bigint, p_ticket text, p_retry boolean)
returns void
language sql security definer
set search_path = ''
as $$
  update private.push_jobs
  set state = case
      when p_ticket is not null then 'sent'
      when p_retry and attempts < 3 then 'waiting'
      else 'failed'
    end,
    ticket = p_ticket, changed_at = now()
  where id = p_id and state = 'sending';
$$;

-- Expo knows after some minutes whether a message arrived.
create function private.push_tickets_to_check()
returns table (ticket text, token text)
language sql security definer
set search_path = ''
as $$
  update private.push_jobs j
  set state = 'checked', changed_at = now()
  where j.id in (
    select w.id from private.push_jobs w
    where w.state = 'sent' and w.changed_at < now() - interval '15 minutes'
    order by w.id
    limit 300
    for update skip locked
  )
  returning j.ticket, j.token;
$$;

create function private.forget_push_token(p_token text)
returns void
language sql security definer
set search_path = ''
as $$ delete from public.push_tokens where token = p_token $$;

-- ---------------------------------------------------------------------------------------------
-- Writing notifications
-- ---------------------------------------------------------------------------------------------

create function private.notify(
  p_recipient_id uuid, p_kind text, p_title text, p_body text, p_key text,
  p_booking_id uuid default null, p_conversation_id uuid default null
)
returns void
language sql security definer
set search_path = ''
as $$
  insert into public.notifications (recipient_id, kind, title, body, event_key, booking_id, conversation_id)
  select p_recipient_id, p_kind, p_title, p_body, p_key, p_booking_id, p_conversation_id
  where p_recipient_id is not null
  on conflict (recipient_id, event_key) do nothing;
$$;

create function private.notify_admins(p_title text, p_body text, p_key text, p_booking_id uuid default null)
returns void
language sql security definer
set search_path = ''
as $$
  select private.notify(a.profile_id, 'admin', p_title, p_body, p_key, p_booking_id) from private.admins a;
$$;

-- Every change of status or fare writes one line of history, so each line is one event.
create function private.notify_booking_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_before public.booking_status_history;
  v_name text;
  v_key text := 'history:' || new.id;
  v_text text;
  v_crew record;
begin
  select * into v_booking from public.bookings where id = new.booking_id;
  v_name := 'Booking ' || v_booking.booking_number;
  select * into v_before from public.booking_status_history
  where booking_id = new.booking_id and id < new.id order by id desc limit 1;

  if v_before.status is distinct from new.status then
    v_text := case new.status
      when 'pending' then 'We received your booking. We will confirm it soon.'
      when 'confirmed' then case v_before.status
        when 'assigned' then 'We are looking for another driver for you.'
        else 'Your booking is confirmed. Open the app to see the fare.'
      end
      when 'on_trip' then 'Your trip has started.'
      when 'completed' then 'Your trip is completed. Thank you.'
      when 'cancelled' then 'This booking is cancelled.'
      when 'expired' then 'This booking was not confirmed in time.'
    end;
    if v_text is not null then
      perform private.notify(v_booking.customer_id, 'booking', v_name, v_text, v_key, v_booking.id);
    end if;
    if new.status = 'pending' then
      perform private.notify_admins('New booking request', v_name || ' waits for confirmation.', v_key, v_booking.id);
    elsif new.status = 'cancelled' then
      perform private.notify_admins('Booking cancelled', v_name || ' is cancelled.', v_key, v_booking.id);
    end if;
  elsif v_before.fare_amount is distinct from new.fare_amount then
    v_text := 'The fare has changed. Open the app to see it.';
    perform private.notify(v_booking.customer_id, 'booking', v_name, v_text, v_key, v_booking.id);
  end if;

  if new.status = 'cancelled' or (new.status = v_before.status and new.status in ('assigned', 'on_trip')) then
    for v_crew in
      select a.supplier_id, d.profile_id from public.booking_assignments a
      left join public.drivers d on d.id = a.driver_id
      where a.booking_id = new.booking_id and a.ended_at is null
    loop
      v_text := case when new.status = 'cancelled' then 'This booking is cancelled.' else 'The fare has changed.' end;
      perform private.notify(v_crew.supplier_id, 'booking', v_name, v_text, v_key, v_booking.id);
      perform private.notify(v_crew.profile_id, 'booking', v_name, v_text, v_key, v_booking.id);
    end loop;
  end if;
  return null;
end;
$$;
create trigger notify_booking_change after insert on public.booking_status_history
  for each row execute function private.notify_booking_change();

-- An admin changed the place, the time or the vehicle.
create function private.notify_trip_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_name text := 'Booking ' || new.booking_number;
  v_key text := 'change:' || new.id || ':' || md5(concat_ws(
    '|', new.pickup_address, new.drop_address, new.pickup_at, new.return_at, new.vehicle_type_id, new.trip_type
  ));
  v_crew record;
begin
  perform private.notify(
    new.customer_id, 'booking', v_name, 'The trip details have changed. Open the app to see them.', v_key, new.id
  );
  for v_crew in
    select a.supplier_id, d.profile_id from public.booking_assignments a
    left join public.drivers d on d.id = a.driver_id
    where a.booking_id = new.id and a.ended_at is null
  loop
    perform private.notify(v_crew.supplier_id, 'booking', v_name, 'The trip details have changed.', v_key, new.id);
    perform private.notify(v_crew.profile_id, 'booking', v_name, 'The trip details have changed.', v_key, new.id);
  end loop;
  return null;
end;
$$;
create trigger notify_trip_change after update on public.bookings
  for each row
  when (
    old.status = new.status
    and new.status in ('pending', 'confirmed', 'assigned')
    and (old.pickup_address, old.drop_address, old.pickup_at, old.return_at, old.vehicle_type_id, old.trip_type)
      is distinct from
      (new.pickup_address, new.drop_address, new.pickup_at, new.return_at, new.vehicle_type_id, new.trip_type)
  )
  execute function private.notify_trip_change();

create function private.notify_assignment()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_name text;
  v_old public.booking_assignments;
  v_driver uuid;
begin
  select * into v_booking from public.bookings where id = new.booking_id;
  v_name := 'Booking ' || v_booking.booking_number;

  if tg_op = 'UPDATE' and old.ended_at is null and new.ended_at is not null then
    -- Whoever is on the booking again gets the message below instead. That is known only at the end of the action,
    -- which is when this trigger runs.
    if not exists (
      select 1 from public.booking_assignments
      where booking_id = new.booking_id and ended_at is null and supplier_id = new.supplier_id
    ) then
      perform private.notify(
        new.supplier_id, 'booking', v_name, 'This booking is no longer assigned to you.', 'ended:' || new.id
      );
    end if;
    if new.driver_id is not null and not exists (
      select 1 from public.booking_assignments
      where booking_id = new.booking_id and ended_at is null and driver_id = new.driver_id
    ) then
      select profile_id into v_driver from public.drivers where id = new.driver_id;
      perform private.notify(
        v_driver, 'booking', v_name, 'This trip is no longer assigned to you.', 'ended:' || new.id
      );
    end if;
    return null;
  end if;
  if new.ended_at is not null then
    return null;
  end if;

  if tg_op = 'INSERT' then
    -- The assignment before this one, if it was replaced in the same action.
    select * into v_old from public.booking_assignments
    where booking_id = new.booking_id and ended_at = new.assigned_at and id <> new.id
    limit 1;
    if v_old.supplier_id is distinct from new.supplier_id then
      perform private.notify(
        new.supplier_id, 'booking', v_name, 'A new booking is assigned to you.', 'assigned:' || new.id, new.booking_id
      );
    end if;
  else
    v_old := old;
  end if;

  if new.driver_id is not null and v_old.driver_id is distinct from new.driver_id then
    select profile_id into v_driver from public.drivers where id = new.driver_id;
    perform private.notify(
      v_driver, 'booking', v_name, 'A new trip is assigned to you. Open the app to accept it.',
      'driver:' || new.id || ':' || new.driver_id, new.booking_id
    );
    if v_old.supplier_id = new.supplier_id then
      perform private.notify(
        new.supplier_id, 'booking', v_name, 'The driver of this booking has changed.',
        'driver:' || new.id || ':' || new.driver_id, new.booking_id
      );
    end if;
    perform private.notify(
      v_booking.customer_id, 'booking', v_name, 'A driver is assigned to your booking.',
      'driver:' || new.id || ':' || new.driver_id, new.booking_id
    );
  elsif v_old.supplier_id is distinct from new.supplier_id then
    perform private.notify(
      v_booking.customer_id, 'booking', v_name, 'Your booking is assigned. The driver follows soon.',
      'assigned:' || new.id, new.booking_id
    );
  elsif v_old.vehicle_id is distinct from new.vehicle_id then
    select profile_id into v_driver from public.drivers where id = new.driver_id;
    perform private.notify(
      v_driver, 'booking', v_name, 'The vehicle of this trip has changed.',
      'vehicle:' || new.id || ':' || new.vehicle_id, new.booking_id
    );
  end if;

  if tg_op = 'UPDATE' then
    if old.accepted_at is null and new.accepted_at is not null then
      perform private.notify(v_booking.customer_id, 'booking', v_name, 'Your driver has accepted the trip.',
        'accepted:' || new.id, new.booking_id);
      perform private.notify(new.supplier_id, 'booking', v_name, 'The driver has accepted the trip.',
        'accepted:' || new.id, new.booking_id);
    end if;
    if old.arriving_at is null and new.arriving_at is not null then
      perform private.notify(v_booking.customer_id, 'booking', v_name, 'Your driver is on the way to the pickup.',
        'arriving:' || new.id, new.booking_id);
    end if;
    if old.arrived_at is null and new.arrived_at is not null then
      perform private.notify(v_booking.customer_id, 'booking', v_name, 'Your driver has arrived at the pickup.',
        'arrived:' || new.id, new.booking_id);
    end if;
  end if;
  return null;
end;
$$;
create constraint trigger notify_assignment after insert or update on public.booking_assignments
  deferrable initially deferred
  for each row execute function private.notify_assignment();

-- A new application goes to the admins, the decision to the applicant.
create function private.notify_application()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'pending' then
      perform private.notify_admins(
        'New supplier application', 'Someone wants to become a supplier.', 'application:' || new.id
      );
    end if;
  elsif new.status <> 'pending' then
    perform private.notify(new.id, 'general', 'Supplier account', case new.status
      when 'approved' then 'Your supplier application is approved.'
      when 'rejected' then 'Your supplier application is not approved.'
      else 'Your supplier account is suspended.'
    end, 'supplier:' || new.id || ':' || new.status || ':' || extract(epoch from now()));
  end if;
  return null;
end;
$$;
create trigger notify_new_application after insert on public.suppliers
  for each row execute function private.notify_application();
create trigger notify_decision after update on public.suppliers
  for each row when (old.status is distinct from new.status) execute function private.notify_application();

-- One notification for each chat until it is read, not one for each message.
create function private.notify_message()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_chat public.conversations;
  v_to uuid;
begin
  select * into v_chat from public.conversations where id = new.conversation_id;
  for v_to in
    select x.id from (
      select v_chat.support_user_id as id
      union select a.profile_id from private.admins a where v_chat.kind = 'support'
      union select v_chat.supplier_id
      union select d.profile_id from public.drivers d where d.id = v_chat.driver_id
      union select b.customer_id from public.bookings b
        where b.id = v_chat.booking_id and v_chat.kind in ('customer_supplier', 'customer_driver')
    ) as x
    where x.id is not null and x.id is distinct from new.sender_id
      -- Admins answer for each other.
      and not (
        v_chat.kind = 'support'
        and new.sender_id is distinct from v_chat.support_user_id
        and x.id <> v_chat.support_user_id
      )
      and not exists (
        select 1 from public.notifications n
        where n.recipient_id = x.id and n.conversation_id = v_chat.id and n.read_at is null
      )
  loop
    perform private.notify(
      v_to, 'chat', 'New message', 'You have a new chat message.', 'message:' || new.id, null, v_chat.id
    );
  end loop;
  return null;
end;
$$;
create trigger notify_message after insert on public.messages
  for each row execute function private.notify_message();

-- Reading the chat also clears its notification.
create function private.clear_chat_notification()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.notifications set read_at = now()
  where recipient_id = new.profile_id and conversation_id = new.conversation_id and read_at is null;
  return null;
end;
$$;
create trigger clear_chat_notification after insert or update on public.conversation_reads
  for each row execute function private.clear_chat_notification();

-- Tells the admins once when a pickup is less than 2 hours away and nobody drives yet. Also clears old jobs.
create function private.alert_admins()
returns void
language plpgsql
set search_path = ''
as $$
begin
  perform private.notify_admins(
    'Booking needs attention', 'Booking ' || b.booking_number || ' starts soon and has no driver.',
    'no-driver:' || b.id || ':' || extract(epoch from b.pickup_at), b.id
  )
  from public.bookings b
  left join public.booking_assignments a on a.booking_id = b.id and a.ended_at is null
  where b.status in ('pending', 'confirmed', 'assigned')
    and b.pickup_at between now() and now() + interval '2 hours'
    and a.driver_id is null;
  delete from private.push_jobs where created_at < now() - interval '7 days';
end;
$$;
select cron.schedule('alert-admins', '*/10 * * * *', 'select private.alert_admins()');

alter publication supabase_realtime add table public.notifications;

-- ---------------------------------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------------------------------

revoke all on function
  private.queue_push, private.take_push_jobs, private.finish_push_job, private.push_tickets_to_check,
  private.forget_push_token, private.notify, private.notify_admins, private.notify_booking_change,
  private.notify_trip_change, private.notify_assignment, private.notify_application, private.notify_message,
  private.clear_chat_notification, private.alert_admins
from public, anon, authenticated, service_role;

-- Only for the server function "send-push", which uses the secret key.
grant execute on function
  private.take_push_jobs, private.finish_push_job, private.push_tickets_to_check, private.forget_push_token
to service_role;

create function public.take_push_jobs(size integer default 100)
returns table (
  id bigint, token text, title text, body text, kind text, booking_id uuid, conversation_id uuid, notification_id uuid
)
language sql set search_path = ''
as $$ select * from private.take_push_jobs(size); $$;
create function public.finish_push_job(id bigint, ticket text default null, retry boolean default false)
returns void language sql set search_path = ''
as $$ select private.finish_push_job(id, ticket, retry); $$;
create function public.push_tickets_to_check()
returns table (ticket text, token text)
language sql set search_path = ''
as $$ select * from private.push_tickets_to_check(); $$;
create function public.forget_push_token(token text)
returns void language sql set search_path = ''
as $$ select private.forget_push_token(token); $$;

revoke all on function
  public.take_push_jobs, public.finish_push_job, public.push_tickets_to_check, public.forget_push_token
from public, anon, authenticated, service_role;
grant execute on function
  public.take_push_jobs, public.finish_push_job, public.push_tickets_to_check, public.forget_push_token
to service_role;
