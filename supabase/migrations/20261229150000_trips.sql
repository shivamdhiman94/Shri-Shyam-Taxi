-- Step 4. Drivers and trips: more about each driver, no double use of a driver or vehicle, the steps before the trip,
-- the latest position of the driver, and the numbers for each person's own dashboard.
-- docs/STEPS-3-7.md explains how to apply and undo this.

-- ---------------------------------------------------------------------------------------------
-- Drivers
-- ---------------------------------------------------------------------------------------------

alter table public.drivers
  add column is_available boolean not null default true,
  add column usual_vehicle_id uuid,
  add column photo_path text,
  add constraint drivers_usual_vehicle_fkey foreign key (usual_vehicle_id, supplier_id)
    references public.vehicles (id, supplier_id) on delete restrict,
  -- A photo lies in the folder of this driver, see "Photos" below.
  add constraint drivers_photo_folder check (starts_with(photo_path, supplier_id || '/' || id || '/'));
comment on column public.drivers.is_available is 'Off duty drivers get no new trips and share no position.';
create index drivers_usual_vehicle_id_idx on public.drivers (usual_vehicle_id, supplier_id);
-- The same person is not added twice under another number.
create unique index drivers_active_license_key on public.drivers (supplier_id, license_number) where is_active;
grant update (is_available, usual_vehicle_id, photo_path) on public.drivers to authenticated;

-- Drivers cannot edit their record. This one thing they decide themselves.
create function private.set_my_availability(p_available boolean)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.drivers set is_available = coalesce(p_available, false) where id = private.my_driver_id();
  if not found then
    raise sqlstate 'PT404' using message = 'No driver account found';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Steps before the trip. The booking itself stays "assigned" until the trip starts.
-- ---------------------------------------------------------------------------------------------

alter table public.booking_assignments
  add column accepted_at timestamptz,
  add column arriving_at timestamptz,
  add column arrived_at timestamptz,
  add constraint booking_assignments_steps_in_order check (
    (arriving_at is null or accepted_at is not null) and (arrived_at is null or arriving_at is not null)
  ),
  add constraint booking_assignments_steps_need_driver check (accepted_at is null or driver_id is not null);

-- ---------------------------------------------------------------------------------------------
-- Conflicts
-- ---------------------------------------------------------------------------------------------

-- Nobody enters how long a one way trip takes. Until then, 6 hours are kept free.
create function private.busy_until(p_pickup_at timestamptz, p_return_at timestamptz)
returns timestamptz
language sql immutable
set search_path = ''
as $$ select coalesce(p_return_at, p_pickup_at + interval '6 hours') $$;

-- Other open bookings of the same driver or vehicle at the same time.
create function private.crew_conflicts(p_booking_id uuid, p_driver_id uuid, p_vehicle_id uuid)
returns table (driver_id uuid, vehicle_id uuid)
language sql stable
set search_path = ''
as $$
  select a.driver_id, a.vehicle_id
  from public.bookings mine
  join public.bookings other
    on other.id <> mine.id
    and other.status in ('assigned', 'on_trip')
    and other.pickup_at < private.busy_until(mine.pickup_at, mine.return_at)
    and mine.pickup_at < case
      -- A trip that takes longer than expected still keeps them busy.
      when other.status = 'on_trip' then greatest(private.busy_until(other.pickup_at, other.return_at), now())
      else private.busy_until(other.pickup_at, other.return_at)
    end
  join public.booking_assignments a on a.booking_id = other.id and a.ended_at is null
  where mine.id = p_booking_id and (a.driver_id = p_driver_id or a.vehicle_id = p_vehicle_id);
$$;

create function private.require_free_crew(p_booking_id uuid, p_driver_id uuid, p_vehicle_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  -- Two bookings that want the same driver or vehicle at the same moment wait for each other, always in this order.
  if p_driver_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('driver:' || p_driver_id, 0));
  end if;
  if p_vehicle_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('vehicle:' || p_vehicle_id, 0));
  end if;
  if exists (select 1 from private.crew_conflicts(p_booking_id, p_driver_id, null)) then
    raise sqlstate 'PT409' using message = 'This driver already has a trip at that time';
  end if;
  if exists (select 1 from private.crew_conflicts(p_booking_id, null, p_vehicle_id)) then
    raise sqlstate 'PT409' using message = 'This vehicle already has a trip at that time';
  end if;
end;
$$;

-- Only for a driver who is new on the booking.
create function private.require_ready_driver(p_booking_id uuid, p_driver_id uuid)
returns void
language plpgsql stable
set search_path = ''
as $$
begin
  if p_driver_id is not null and not exists (
    select 1
    from public.drivers d
    left join public.profiles p on p.id = d.profile_id
    where d.id = p_driver_id
      and d.is_available
      and (p.id is null or p.status = 'active')
      and (d.license_expires_on is null or d.license_expires_on >= (
        select (b.pickup_at at time zone 'Asia/Kolkata')::date from public.bookings b where b.id = p_booking_id
      ))
  ) then
    raise sqlstate 'PT409' using message = 'This driver is off duty, blocked or has an expired licence';
  end if;
end;
$$;

-- When an admin moves the pickup or return, the driver and vehicle must still be free.
create function private.guard_new_times()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_assignment public.booking_assignments;
begin
  select * into v_assignment from public.booking_assignments where booking_id = new.id and ended_at is null;
  perform private.require_free_crew(new.id, v_assignment.driver_id, v_assignment.vehicle_id);
  return null;
end;
$$;
create trigger guard_new_times after update on public.bookings
  for each row
  when (
    new.status = 'assigned'
    and (old.pickup_at is distinct from new.pickup_at or old.return_at is distinct from new.return_at)
  )
  execute function private.guard_new_times();

-- As before, and also: the driver and vehicle are free and ready, and the same choice again changes nothing.
create or replace function private.assign_booking(
  p_booking_id uuid, p_supplier_id uuid, p_driver_id uuid, p_vehicle_id uuid
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_old public.booking_assignments;
begin
  perform private.require_admin();

  -- Locking the booking first makes simultaneous changes wait for each other.
  perform 1 from public.bookings
  where id = p_booking_id and status in ('confirmed', 'assigned')
  for update;
  if not found then
    raise sqlstate 'PT404' using message = 'No confirmed booking found';
  end if;

  select * into v_old from public.booking_assignments where booking_id = p_booking_id and ended_at is null;
  if (v_old.supplier_id, v_old.driver_id, v_old.vehicle_id)
    is not distinct from (p_supplier_id, p_driver_id, p_vehicle_id)
  then
    return;
  end if;

  if not exists (
    select 1
    from public.suppliers s
    join public.profiles p on p.id = s.id
    where s.id = p_supplier_id and s.status = 'approved' and p.status = 'active'
  ) then
    raise exception 'Choose an approved supplier';
  end if;
  perform private.require_usable_crew(p_supplier_id, p_driver_id, p_vehicle_id);
  if p_driver_id is distinct from v_old.driver_id then
    perform private.require_ready_driver(p_booking_id, p_driver_id);
  end if;
  perform private.require_free_crew(p_booking_id, p_driver_id, p_vehicle_id);

  update public.booking_assignments
  set ended_at = now()
  where booking_id = p_booking_id and ended_at is null;

  insert into public.booking_assignments (booking_id, supplier_id, driver_id, vehicle_id, assigned_by)
  values (p_booking_id, p_supplier_id, p_driver_id, p_vehicle_id, auth.uid());

  update public.bookings
  set status = 'assigned', status_note = null
  where id = p_booking_id and status = 'confirmed';
end;
$$;

-- As before, and also: replacing a driver or vehicle starts a new assignment, so the old one stays in the history.
create or replace function private.set_trip_crew(p_booking_id uuid, p_driver_id uuid, p_vehicle_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_old public.booking_assignments;
  v_same_driver boolean;
begin
  perform 1 from public.bookings where id = p_booking_id and status = 'assigned' for update;
  if found then
    select * into v_old
    from public.booking_assignments
    where booking_id = p_booking_id
      and ended_at is null
      and (supplier_id = private.my_supplier_id() or private.is_admin());
  end if;
  if v_old.id is null then
    raise sqlstate 'PT404' using message = 'No assigned booking found';
  end if;
  if (v_old.driver_id, v_old.vehicle_id) is not distinct from (p_driver_id, p_vehicle_id) then
    return;
  end if;

  v_same_driver := v_old.driver_id is not distinct from p_driver_id;
  perform private.require_usable_crew(v_old.supplier_id, p_driver_id, p_vehicle_id);
  if not v_same_driver then
    perform private.require_ready_driver(p_booking_id, p_driver_id);
  end if;
  perform private.require_free_crew(p_booking_id, p_driver_id, p_vehicle_id);

  if v_old.driver_id is null and v_old.vehicle_id is null then
    update public.booking_assignments
    set driver_id = p_driver_id, vehicle_id = p_vehicle_id
    where id = v_old.id;
    return;
  end if;

  update public.booking_assignments set ended_at = now() where id = v_old.id;
  insert into public.booking_assignments (
    booking_id, supplier_id, driver_id, vehicle_id, assigned_by, accepted_at, arriving_at, arrived_at
  )
  values (
    p_booking_id, v_old.supplier_id, p_driver_id, p_vehicle_id, auth.uid(),
    case when v_same_driver then v_old.accepted_at end,
    case when v_same_driver then v_old.arriving_at end,
    case when v_same_driver then v_old.arrived_at end
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Moving the trip along: the assigned driver, their supplier (for a driver without the app) or an admin
-- ---------------------------------------------------------------------------------------------

create function private.advance_trip(p_booking_id uuid, p_step text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_pickup_at timestamptz;
  v_now public.booking_assignments;
begin
  select pickup_at into v_pickup_at from public.bookings
  where id = p_booking_id
    and status = 'assigned'
    and (id in (select private.my_assigned_booking_ids()) or private.is_admin())
  for update;
  if not found then
    raise sqlstate 'PT404' using message = 'No assigned booking found';
  end if;

  select * into v_now from public.booking_assignments where booking_id = p_booking_id and ended_at is null;
  if v_now.driver_id is null or v_now.vehicle_id is null then
    raise sqlstate 'PT409' using message = 'Choose a driver and a vehicle first';
  end if;

  -- Doing the same step again changes nothing, so a retry is safe.
  if p_step = 'accepted' then
    update public.booking_assignments set accepted_at = now() where id = v_now.id and accepted_at is null;
  elsif p_step = 'arriving' then
    if v_now.accepted_at is null then
      raise sqlstate 'PT409' using message = 'Accept the trip first';
    end if;
    -- The customer sees the position of the driver from this step on.
    if v_pickup_at > now() + interval '12 hours' then
      raise sqlstate 'PT409' using message = 'This is possible from 12 hours before the pickup';
    end if;
    update public.booking_assignments set arriving_at = now() where id = v_now.id and arriving_at is null;
  elsif p_step = 'arrived' then
    if v_now.arriving_at is null then
      raise sqlstate 'PT409' using message = 'Set out for the pickup first';
    end if;
    update public.booking_assignments set arrived_at = now() where id = v_now.id and arrived_at is null;
  else
    raise sqlstate 'PT400' using message = 'Unknown step';
  end if;
end;
$$;

-- As before, and also: the driver has arrived (an admin may skip that) and is not on another trip.
create or replace function private.start_trip(p_booking_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_now public.booking_assignments;
begin
  perform 1 from public.bookings
  where id = p_booking_id
    and status = 'assigned'
    and (id in (select private.my_assigned_booking_ids()) or private.is_admin())
  for update;
  if not found then
    raise sqlstate 'PT404' using message = 'No assigned booking found';
  end if;

  select * into v_now from public.booking_assignments where booking_id = p_booking_id and ended_at is null;
  if v_now.arrived_at is null and not private.is_admin() then
    raise sqlstate 'PT409' using message = 'Arrive at the pickup first';
  end if;
  if v_now.driver_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('driver:' || v_now.driver_id, 0));
  end if;
  if v_now.vehicle_id is not null then
    perform pg_advisory_xact_lock(hashtextextended('vehicle:' || v_now.vehicle_id, 0));
  end if;
  if exists (
    select 1
    from public.booking_assignments a
    join public.bookings b on b.id = a.booking_id
    where a.ended_at is null
      and b.status = 'on_trip'
      and (a.driver_id = v_now.driver_id or a.vehicle_id = v_now.vehicle_id)
  ) then
    raise sqlstate 'PT409' using message = 'Complete the other trip of this driver or vehicle first';
  end if;

  update public.bookings set status = 'on_trip', status_note = null where id = p_booking_id;
end;
$$;

-- What everyone on the booking may see besides trip_details.
create function private.trip_progress(p_booking_id uuid)
returns table (
  supplier_name text, driver_photo text, accepted_at timestamptz, arriving_at timestamptz, arrived_at timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  select s.business_name, d.photo_path, a.accepted_at, a.arriving_at, a.arrived_at
  from public.bookings b
  join public.booking_assignments a on a.booking_id = b.id and a.ended_at is null
  join public.suppliers s on s.id = a.supplier_id
  left join public.drivers d on d.id = a.driver_id
  where b.id = p_booking_id
    and (
      b.customer_id = private.active_user_id()
      or b.id in (select private.my_assigned_booking_ids())
      or private.is_admin()
    );
$$;

-- The drivers and vehicles to choose from for one booking. Suppliers get their own, for bookings assigned to them.
create function private.crew_for(p_booking_id uuid, p_supplier_id uuid)
returns table (
  kind text, id uuid, name text, vehicle_type_id text, usual_vehicle_id uuid, problem text
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_supplier_id uuid := case when private.is_admin() then p_supplier_id else private.my_supplier_id() end;
begin
  if not private.is_admin() and (
    v_supplier_id is null or p_booking_id not in (select private.my_assigned_booking_ids())
  ) then
    raise sqlstate 'PT404' using message = 'No assigned booking found';
  end if;
  return query
  select 'driver', d.id, d.full_name, null::text, d.usual_vehicle_id, case
    when not d.is_available then 'Off duty'
    when p.status = 'blocked' then 'Blocked'
    when d.license_expires_on < (b.pickup_at at time zone 'Asia/Kolkata')::date then 'Licence expired'
    when exists (select 1 from private.crew_conflicts(b.id, d.id, null)) then 'On another trip'
  end
  from public.drivers d
  join public.bookings b on b.id = p_booking_id
  left join public.profiles p on p.id = d.profile_id
  where d.supplier_id = v_supplier_id and d.is_active
  union all
  select 'vehicle', v.id, concat_ws(' • ', v.registration_number, v.model), v.vehicle_type_id, null, case
    when exists (select 1 from private.crew_conflicts(b.id, null, v.id)) then 'On another trip'
  end
  from public.vehicles v
  join public.bookings b on b.id = p_booking_id
  where v.supplier_id = v_supplier_id and v.is_active
  order by 1, 3;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- The latest position of the driver
-- ---------------------------------------------------------------------------------------------

-- One row for each running trip, never a trail. It is deleted when the trip ends or gets another driver.
create table public.trip_locations (
  booking_id uuid primary key references public.bookings (id) on delete cascade,
  driver_id uuid not null references public.drivers (id) on delete cascade,
  latitude double precision not null,
  longitude double precision not null,
  accuracy_meters real,
  recorded_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint trip_locations_latitude_range check (latitude between -90 and 90),
  constraint trip_locations_longitude_range check (longitude between -180 and 180),
  constraint trip_locations_accuracy_range check (accuracy_meters between 0 and 100000)
);
create index trip_locations_driver_id_idx on public.trip_locations (driver_id);
alter table public.trip_locations enable row level security;
revoke all on public.trip_locations from anon, authenticated, service_role;
grant select on public.trip_locations to authenticated;

create policy "The customer of the trip and admins see the driver"
on public.trip_locations for select to authenticated
using (
  exists (
    select 1 from public.bookings b
    where b.id = trip_locations.booking_id and b.customer_id = (select private.active_user_id())
  )
  or (select private.is_admin())
);

-- Only the driver of the trip, on duty, from "arriving" until the trip ends. Answers whether the app should go on.
create function private.share_location(
  p_booking_id uuid, p_latitude double precision, p_longitude double precision, p_accuracy real,
  p_recorded_at timestamptz
)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
declare
  v_driver_id uuid := private.my_driver_id();
begin
  -- Waits for a change of the booking, so no position arrives after the trip has ended.
  perform 1
  from public.bookings b
  where b.id = p_booking_id and b.status in ('assigned', 'on_trip')
  for share;
  if not found or not exists (
    select 1
    from public.booking_assignments a
    join public.drivers d on d.id = a.driver_id
    where a.booking_id = p_booking_id
      and a.ended_at is null
      and a.driver_id = v_driver_id
      and a.arriving_at is not null
      and d.is_available
  ) then
    return false;
  end if;
  -- A position from the future or from long ago says nothing about now.
  if p_recorded_at > now() + interval '2 minutes' or p_recorded_at < now() - interval '15 minutes' then
    return true;
  end if;

  insert into public.trip_locations (booking_id, driver_id, latitude, longitude, accuracy_meters, recorded_at)
  values (p_booking_id, v_driver_id, p_latitude, p_longitude, p_accuracy, p_recorded_at)
  on conflict (booking_id) do update
  set driver_id = excluded.driver_id, latitude = excluded.latitude, longitude = excluded.longitude,
    accuracy_meters = excluded.accuracy_meters, recorded_at = excluded.recorded_at
  where trip_locations.recorded_at < excluded.recorded_at;
  return true;
end;
$$;

create function private.forget_location()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'bookings' then
    delete from public.trip_locations where booking_id = new.id;
  elsif tg_table_name = 'drivers' then
    delete from public.trip_locations where driver_id = new.id;
  else
    delete from public.trip_locations where booking_id = new.booking_id;
  end if;
  return null;
end;
$$;
create trigger forget_location after update on public.bookings
  for each row when (old.status is distinct from new.status and new.status not in ('assigned', 'on_trip'))
  execute function private.forget_location();
create trigger forget_location after update on public.booking_assignments
  for each row when (old.ended_at is null and new.ended_at is not null) execute function private.forget_location();
create trigger forget_location after update on public.drivers
  for each row when (not (new.is_available and new.is_active)) execute function private.forget_location();

-- The app gets each new position at once. The rule for reading applies there as well.
alter publication supabase_realtime add table public.trip_locations;

-- ---------------------------------------------------------------------------------------------
-- Photos of drivers: "<supplier>/<driver>/<name>" in a private bucket
-- ---------------------------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('driver-photos', 'driver-photos', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Photos that a driver or a customer may see: their own, and that of the driver of an open booking.
create function private.my_driver_photos()
returns setof text
language sql stable security definer
set search_path = ''
as $$
  select d.photo_path from public.drivers d
  where d.photo_path is not null and d.id = private.my_driver_id()
  union
  select d.photo_path
  from public.bookings b
  join public.booking_assignments a on a.booking_id = b.id and a.ended_at is null
  join public.drivers d on d.id = a.driver_id
  where d.photo_path is not null
    and b.customer_id = private.active_user_id()
    and b.status in ('assigned', 'on_trip');
$$;

create policy "See driver photos"
on storage.objects for select to authenticated
using (
  bucket_id = 'driver-photos'
  and (
    split_part(name, '/', 1) = (select private.my_supplier_id())::text
    or name in (select private.my_driver_photos())
    or (select private.is_admin())
  )
);
create policy "Suppliers add photos of their drivers"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'driver-photos'
  and split_part(name, '/', 1) = (select private.my_supplier_id())::text
  and split_part(name, '/', 2) in (
    select d.id::text from public.drivers d where d.supplier_id = (select private.my_supplier_id())
  )
);
create policy "Suppliers remove photos of their drivers"
on storage.objects for delete to authenticated
using (bucket_id = 'driver-photos' and split_part(name, '/', 1) = (select private.my_supplier_id())::text);

-- ---------------------------------------------------------------------------------------------
-- Each person's own numbers
-- ---------------------------------------------------------------------------------------------

create function private.completed_at(p_booking_id uuid)
returns timestamptz
language sql stable
set search_path = ''
as $$
  select max(created_at) from public.booking_status_history
  where booking_id = p_booking_id and status = 'completed';
$$;

create function private.my_dashboard()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_role text := private.my_role();
  v_id uuid := private.active_user_id();
  v_supplier_id uuid := private.my_supplier_id();
  v_driver_id uuid := private.my_driver_id();
  v_month timestamptz := date_trunc('month', now(), 'Asia/Kolkata');
begin
  if v_role = 'admin' then
    if not private.is_admin() then
      return '{}';
    end if;
    return (
      select jsonb_build_object(
        'pending', count(*) filter (where status = 'pending'),
        'active', count(*) filter (where status in ('confirmed', 'assigned', 'on_trip')),
        'completed', count(*) filter (where status = 'completed')
      ) from public.bookings
    );
  elsif v_role = 'customer' then
    return (
      select jsonb_build_object(
        'active', count(*) filter (where status in ('pending', 'confirmed', 'assigned', 'on_trip')),
        'completed', count(*) filter (where status = 'completed'),
        'total', count(*)
      ) from public.bookings where customer_id = v_id
    );
  end if;

  return (
    select jsonb_build_object(
      'active', count(*) filter (where b.status in ('assigned', 'on_trip')),
      'completed', count(*) filter (where b.status = 'completed'),
      'month_completed', count(*) filter (where b.status = 'completed' and private.completed_at(b.id) >= v_month),
      'month_fares', case when v_role = 'supplier' then coalesce(sum(b.fare_amount)
        filter (where b.status = 'completed' and private.completed_at(b.id) >= v_month), 0) end,
      'vehicles', (select count(*) from public.vehicles where supplier_id = v_supplier_id and is_active),
      'drivers', (select count(*) from public.drivers where supplier_id = v_supplier_id and is_active),
      'available', (select is_available from public.drivers where id = v_driver_id)
    )
    from public.booking_assignments a
    join public.bookings b on b.id = a.booking_id
    where a.ended_at is null and (a.supplier_id = v_supplier_id or a.driver_id = v_driver_id)
  );
end;
$$;

-- A supplier's completed trips. "received" is what an admin has recorded, not what the driver says.
create function private.my_earnings(p_from date, p_to date)
returns table (
  booking_number bigint, completed_at timestamptz, driver_name text, fare numeric, received numeric
)
language sql stable security definer
set search_path = ''
as $$
  select b.booking_number, h.created_at, d.full_name, b.fare_amount, coalesce((
    select sum(p.amount) from public.payments p where p.booking_id = b.id and p.status = 'received'
  ), 0)
  from public.booking_assignments a
  join public.bookings b on b.id = a.booking_id and b.status = 'completed'
  join public.booking_status_history h on h.booking_id = b.id and h.status = 'completed'
  left join public.drivers d on d.id = a.driver_id
  where a.ended_at is null
    and a.supplier_id = private.my_supplier_id()
    and h.created_at >= p_from::timestamp at time zone 'Asia/Kolkata'
    and h.created_at < (p_to + 1)::timestamp at time zone 'Asia/Kolkata'
  order by h.created_at desc;
$$;

-- ---------------------------------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------------------------------

revoke all on function
  private.set_my_availability, private.busy_until, private.crew_conflicts, private.require_free_crew,
  private.require_ready_driver, private.guard_new_times, private.advance_trip, private.trip_progress,
  private.crew_for, private.share_location, private.forget_location, private.my_driver_photos,
  private.completed_at, private.my_dashboard, private.my_earnings
from public, anon, authenticated, service_role;
grant execute on function
  private.set_my_availability, private.advance_trip, private.trip_progress, private.crew_for,
  private.share_location, private.my_driver_photos, private.my_dashboard, private.my_earnings
to authenticated;

create function public.set_my_availability(available boolean)
returns void language sql set search_path = ''
as $$ select private.set_my_availability(available); $$;

create function public.advance_trip(booking_id uuid, step text)
returns void language sql set search_path = ''
as $$ select private.advance_trip(booking_id, step); $$;

create function public.trip_progress(booking_id uuid)
returns table (
  supplier_name text, driver_photo text, accepted_at timestamptz, arriving_at timestamptz, arrived_at timestamptz
)
language sql stable set search_path = ''
as $$ select * from private.trip_progress(booking_id); $$;

create function public.crew_for(booking_id uuid, supplier_id uuid default null)
returns table (kind text, id uuid, name text, vehicle_type_id text, usual_vehicle_id uuid, problem text)
language sql stable set search_path = ''
as $$ select * from private.crew_for(booking_id, supplier_id); $$;

create function public.share_location(
  booking_id uuid, latitude double precision, longitude double precision, accuracy real, recorded_at timestamptz
)
returns boolean language sql set search_path = ''
as $$ select private.share_location(booking_id, latitude, longitude, accuracy, recorded_at); $$;

create function public.my_dashboard()
returns jsonb language sql stable set search_path = ''
as $$ select private.my_dashboard(); $$;

create function public.my_earnings(from_date date, to_date date)
returns table (booking_number bigint, completed_at timestamptz, driver_name text, fare numeric, received numeric)
language sql stable set search_path = ''
as $$ select * from private.my_earnings(from_date, to_date); $$;

revoke all on function
  public.set_my_availability, public.advance_trip, public.trip_progress, public.crew_for, public.share_location,
  public.my_dashboard, public.my_earnings
from public, anon, authenticated, service_role;
grant execute on function
  public.set_my_availability, public.advance_trip, public.trip_progress, public.crew_for, public.share_location,
  public.my_dashboard, public.my_earnings
to authenticated;
