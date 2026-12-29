-- Protects the bookings: the same one is never saved twice, a customer has at most 5 open ones, a customer gives a
-- reason for cancelling, and a booking that nobody confirmed expires after its pickup time.
-- docs/BOOKING-MIGRATION.md explains how to apply this and how to undo it.

-- ---------------------------------------------------------------------------------------------
-- The same booking only once
-- ---------------------------------------------------------------------------------------------

-- The app makes one id for each filled-in form and sends it again with every retry. The database accepts it once
-- per customer, also when two requests arrive at the same moment. Without an id, every request counts as a new one.
alter table public.bookings
  add column request_id uuid not null default gen_random_uuid(),
  add constraint bookings_request_id_key unique (customer_id, request_id);
comment on column public.bookings.request_id is 'Made by the app for each form, so that a retry cannot book twice.';

grant insert (request_id) on public.bookings to authenticated;

-- ---------------------------------------------------------------------------------------------
-- At most 5 open bookings for a customer
-- ---------------------------------------------------------------------------------------------

-- Runs with the rights of the person who books, who can always read their own bookings. Admins and server code are
-- not limited. Someone who books in the name of another person is refused by the access rules, so nothing is counted
-- for them here.
create function private.limit_open_bookings()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.customer_id is distinct from auth.uid() or private.is_admin() then
    return new;
  end if;

  -- Requests of the same customer wait for each other, so they cannot take the last place together.
  perform pg_advisory_xact_lock(hashtextextended('booking:' || new.customer_id, 0));

  -- A retry of a saved booking is not a new one. The rule above refuses it.
  if exists (
    select 1 from public.bookings
    where customer_id = new.customer_id and request_id = new.request_id
  ) then
    return new;
  end if;

  if (
    select count(*) from public.bookings
    where customer_id = new.customer_id
      and (
        status in ('confirmed', 'assigned', 'on_trip')
        -- After the pickup time it only waits to be marked as expired.
        or (status = 'pending' and pickup_at > now())
      )
  ) >= 5 then
    raise sqlstate 'PT409' using message = 'You already have 5 open bookings';
  end if;

  return new;
end;
$$;

create trigger limit_open_bookings before insert on public.bookings
  for each row execute function private.limit_open_bookings();

-- ---------------------------------------------------------------------------------------------
-- A customer gives a reason for cancelling
-- ---------------------------------------------------------------------------------------------

-- The same as before, except for the last check.
create or replace function private.cancel_booking(p_booking_id uuid, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.bookings
  set status = 'cancelled', status_note = p_reason
  where id = p_booking_id
    and (
      (
        customer_id = private.active_user_id()
        and status in ('pending', 'confirmed', 'assigned')
      )
      or (
        private.is_admin()
        and status in ('pending', 'confirmed', 'assigned', 'on_trip')
      )
    );

  if not found then
    raise sqlstate 'PT404' using message = 'No booking found that you can cancel';
  end if;

  -- The error also undoes the change above.
  if coalesce(btrim(p_reason), '') = '' and not private.is_admin() then
    raise sqlstate 'PT400' using message = 'Give a reason for cancelling';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Unconfirmed bookings expire after their pickup time
-- ---------------------------------------------------------------------------------------------

-- One line for each run: when, and how many bookings expired. Nothing about people. Kept for 30 days.
create table private.booking_expiry_runs (
  id bigint generated always as identity primary key,
  ran_at timestamptz not null default now(),
  expired integer not null
);
create index booking_expiry_runs_ran_at_idx on private.booking_expiry_runs (ran_at);
alter table private.booking_expiry_runs enable row level security;
revoke all on private.booking_expiry_runs from anon, authenticated, service_role;

-- Only pending bookings are touched, so running it again changes nothing. Nobody has the right to call it; only the
-- scheduler does, as the owner of the database.
create function private.expire_bookings()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_expired integer;
begin
  update public.bookings
  set status = 'expired', status_note = 'Not confirmed before the pickup time'
  where status = 'pending' and pickup_at <= now();
  get diagnostics v_expired = row_count;

  insert into private.booking_expiry_runs (expired) values (v_expired);
  delete from private.booking_expiry_runs where ran_at < now() - interval '30 days';
  return v_expired;
end;
$$;

-- The scheduler of Supabase. The local tests bring a stand-in for it.
do $$
begin
  if to_regnamespace('cron') is null then
    create extension pg_cron with schema pg_catalog;
  end if;
end;
$$;

select cron.schedule('expire-bookings', '*/5 * * * *', 'select private.expire_bookings()');
-- The scheduler keeps its own list of runs forever.
select cron.schedule(
  'clean-scheduler-log', '30 21 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$
);
