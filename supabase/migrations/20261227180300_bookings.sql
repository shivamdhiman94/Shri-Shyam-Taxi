-- 4 of 7. Bookings, who they are assigned to, their history, and payments.

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  -- The short number people see and quote on the phone.
  booking_number bigint generated always as identity (start with 1000001) unique,
  customer_id uuid not null default auth.uid() references public.customers (id) on delete restrict,
  trip_type public.trip_type not null,
  vehicle_type_id text not null references public.vehicle_types (id) on delete restrict,
  pickup_address text not null,
  drop_address text not null,
  pickup_at timestamptz not null,
  return_at timestamptz,
  notes text,
  fare_amount numeric(10, 2),
  status public.booking_status not null default 'pending',
  status_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bookings_pickup_address_length check (char_length(btrim(pickup_address)) between 2 and 300),
  constraint bookings_drop_address_length check (char_length(btrim(drop_address)) between 2 and 300),
  constraint bookings_notes_length check (char_length(notes) <= 500),
  constraint bookings_status_note_length check (char_length(status_note) <= 500),
  constraint bookings_return_only_for_round_trip check ((trip_type = 'round_trip') = (return_at is not null)),
  constraint bookings_return_after_pickup check (return_at > pickup_at),
  -- Postgres accepts "infinity" as a date, which would count as a return date without being one.
  constraint bookings_dates_are_real check (isfinite(pickup_at) and isfinite(return_at)),
  -- The upper limit also rejects "NaN", which Postgres counts as larger than every number.
  constraint bookings_fare_range check (fare_amount > 0 and fare_amount < 10000000),
  constraint bookings_fare_set_when_confirmed check (
    fare_amount is not null or status in ('pending', 'cancelled', 'expired')
  )
);
comment on column public.bookings.fare_amount is 'In rupees. Empty until an admin confirms the booking.';
comment on column public.bookings.status_note is
  'Reason given with the latest status, such as why it was cancelled. Everyone on the booking can read it.';

create index bookings_customer_id_idx on public.bookings (customer_id, created_at desc);
create index bookings_status_idx on public.bookings (status, pickup_at);
create index bookings_vehicle_type_id_idx on public.bookings (vehicle_type_id);

-- One row each time a booking is given to a supplier. The row without "ended_at" is the
-- current one, and it alone decides which supplier and driver can see the booking.
create table public.booking_assignments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete restrict,
  supplier_id uuid not null references public.suppliers (id) on delete restrict,
  driver_id uuid,
  vehicle_id uuid,
  assigned_by uuid references public.profiles (id) on delete set null,
  assigned_at timestamptz not null default now(),
  ended_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint booking_assignments_ends_after_start check (ended_at >= assigned_at),
  -- The driver and vehicle must belong to the assigned supplier.
  constraint booking_assignments_driver_fkey foreign key (driver_id, supplier_id)
    references public.drivers (id, supplier_id) on delete restrict,
  constraint booking_assignments_vehicle_fkey foreign key (vehicle_id, supplier_id)
    references public.vehicles (id, supplier_id) on delete restrict
);

create unique index booking_assignments_one_current_key
  on public.booking_assignments (booking_id) where ended_at is null;
create index booking_assignments_booking_id_idx on public.booking_assignments (booking_id);
create index booking_assignments_supplier_id_idx on public.booking_assignments (supplier_id);
create index booking_assignments_driver_id_idx on public.booking_assignments (driver_id, supplier_id);
create index booking_assignments_vehicle_id_idx on public.booking_assignments (vehicle_id, supplier_id);
create index booking_assignments_assigned_by_idx on public.booking_assignments (assigned_by);

-- Written by a trigger whenever the status or fare changes. Nobody can edit or delete it in the app.
create table public.booking_status_history (
  id bigint generated always as identity primary key,
  booking_id uuid not null references public.bookings (id) on delete restrict,
  status public.booking_status not null,
  fare_amount numeric(10, 2),
  note text,
  changed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
comment on column public.booking_status_history.changed_by is 'Empty when the system made the change.';

create index booking_status_history_booking_id_idx
  on public.booking_status_history (booking_id, created_at);
create index booking_status_history_changed_by_idx on public.booking_status_history (changed_by);

-- Cash and direct UPI payments, recorded by an admin. To correct a mistake, an admin marks the
-- payment "void" and adds a new one, so the amounts themselves never change.
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete restrict,
  amount numeric(10, 2) not null,
  method public.payment_method not null,
  upi_reference text,
  status public.payment_status not null default 'received',
  note text,
  paid_at timestamptz not null default now(),
  recorded_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payments_amount_range check (amount > 0 and amount < 10000000),
  constraint payments_note_length check (char_length(note) <= 500),
  constraint payments_upi_reference_format check (upi_reference ~ '^[A-Za-z0-9]{6,35}$'),
  constraint payments_upi_reference_only_for_upi check (method = 'upi' or upi_reference is null)
);
comment on column public.payments.note is 'The customer can read this.';

create index payments_booking_id_idx on public.payments (booking_id);
create index payments_recorded_by_idx on public.payments (recorded_by);
-- The same UPI transaction cannot be counted twice.
create unique index payments_upi_reference_key
  on public.payments (upi_reference) where status = 'received';

-- Status rules. These apply to everyone, including admins and server code.
create function private.enforce_booking_status()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_assignment public.booking_assignments;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'pending' then
      raise exception 'A new booking must start as pending';
    end if;
    return new;
  end if;

  if (old.status, new.status) not in (
    ('pending', 'confirmed'), ('pending', 'cancelled'), ('pending', 'expired'),
    ('confirmed', 'assigned'), ('confirmed', 'cancelled'),
    ('assigned', 'confirmed'), ('assigned', 'on_trip'), ('assigned', 'cancelled'),
    ('on_trip', 'completed'), ('on_trip', 'cancelled')
  ) then
    raise exception 'A booking cannot go from % to %', old.status, new.status;
  end if;

  select * into v_assignment
  from public.booking_assignments
  where booking_id = new.id and ended_at is null;

  if new.status = 'confirmed' and v_assignment.id is not null then
    raise exception 'End the current assignment first';
  end if;
  if new.status in ('assigned', 'on_trip', 'completed') and v_assignment.id is null then
    raise exception 'The booking is not assigned to a supplier';
  end if;
  if new.status = 'on_trip' and (v_assignment.driver_id is null or v_assignment.vehicle_id is null) then
    raise exception 'Choose a driver and a vehicle before starting the trip';
  end if;

  return new;
end;
$$;

create function private.log_booking_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.booking_status_history (booking_id, status, fare_amount, note, changed_by)
  values (
    new.id,
    new.status,
    new.fare_amount,
    case when new.status is distinct from old.status then new.status_note end,
    auth.uid()
  );
  return null;
end;
$$;

create trigger enforce_first_status before insert on public.bookings
  for each row execute function private.enforce_booking_status();
create trigger enforce_status_change before update on public.bookings
  for each row when (old.status is distinct from new.status)
  execute function private.enforce_booking_status();

create trigger log_new_booking after insert on public.bookings
  for each row execute function private.log_booking_status();
create trigger log_booking_change after update on public.bookings
  for each row
  when (old.status is distinct from new.status or old.fare_amount is distinct from new.fare_amount)
  execute function private.log_booking_status();

create trigger set_updated_at before update on public.bookings
  for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.booking_assignments
  for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.payments
  for each row execute function private.set_updated_at();

alter table public.bookings enable row level security;
alter table public.booking_assignments enable row level security;
alter table public.booking_status_history enable row level security;
alter table public.payments enable row level security;
revoke all on public.bookings, public.booking_assignments, public.booking_status_history, public.payments
  from anon, authenticated;
