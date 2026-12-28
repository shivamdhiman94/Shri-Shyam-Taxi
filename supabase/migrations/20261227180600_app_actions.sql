-- 7 of 7. Actions the app can call.
--
-- Each action has two parts. The "public" part is only a doorway for the app and holds no rights.
-- The "private" part checks who is asking and then does the work. The checks sit in the query
-- itself, so anyone without access gets "not found" and cannot tell whether the booking exists.

-- ---------------------------------------------------------------------------------------------
-- Shared checks. The app cannot call these; only the actions below do, with their own rights.
-- ---------------------------------------------------------------------------------------------

create function private.require_admin()
returns void
language plpgsql stable
set search_path = ''
as $$
begin
  if private.is_admin() is not true then
    raise insufficient_privilege using message = 'Only an admin can do this';
  end if;
end;
$$;

create function private.require_usable_crew(p_supplier_id uuid, p_driver_id uuid, p_vehicle_id uuid)
returns void
language plpgsql stable
set search_path = ''
as $$
begin
  if p_driver_id is not null and not exists (
    select 1 from public.drivers
    where id = p_driver_id and supplier_id = p_supplier_id and is_active
  ) then
    raise exception 'Choose an active driver of this supplier';
  end if;
  if p_vehicle_id is not null and not exists (
    select 1 from public.vehicles
    where id = p_vehicle_id and supplier_id = p_supplier_id and is_active
  ) then
    raise exception 'Choose an active vehicle of this supplier';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Admin actions
-- ---------------------------------------------------------------------------------------------

create function private.confirm_booking(p_booking_id uuid, p_fare numeric)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform private.require_admin();

  update public.bookings
  set status = 'confirmed', fare_amount = p_fare, status_note = null
  where id = p_booking_id and status = 'pending';

  if not found then
    raise sqlstate 'PT404' using message = 'No pending booking found';
  end if;
end;
$$;

-- Assigns a confirmed booking, or moves an assigned one to another supplier or crew.
create function private.assign_booking(
  p_booking_id uuid, p_supplier_id uuid, p_driver_id uuid, p_vehicle_id uuid
)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform private.require_admin();

  -- Locking the booking first makes simultaneous changes wait for each other.
  perform 1 from public.bookings
  where id = p_booking_id and status in ('confirmed', 'assigned')
  for update;
  if not found then
    raise sqlstate 'PT404' using message = 'No confirmed booking found';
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

-- Takes the booking back from the supplier, who loses access to it at once.
create function private.unassign_booking(p_booking_id uuid, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform private.require_admin();

  perform 1 from public.bookings where id = p_booking_id and status = 'assigned' for update;
  if not found then
    raise sqlstate 'PT404' using message = 'No assigned booking found';
  end if;

  update public.booking_assignments
  set ended_at = now()
  where booking_id = p_booking_id and ended_at is null;

  update public.bookings
  set status = 'confirmed', status_note = p_reason
  where id = p_booking_id;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Supplier and driver actions (an admin can also do these)
-- ---------------------------------------------------------------------------------------------

create function private.set_trip_crew(p_booking_id uuid, p_driver_id uuid, p_vehicle_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_supplier_id uuid;
begin
  perform 1 from public.bookings where id = p_booking_id and status = 'assigned' for update;
  if found then
    select supplier_id into v_supplier_id
    from public.booking_assignments
    where booking_id = p_booking_id
      and ended_at is null
      and (supplier_id = private.my_supplier_id() or private.is_admin());
  end if;
  if v_supplier_id is null then
    raise sqlstate 'PT404' using message = 'No assigned booking found';
  end if;

  perform private.require_usable_crew(v_supplier_id, p_driver_id, p_vehicle_id);

  update public.booking_assignments
  set driver_id = p_driver_id, vehicle_id = p_vehicle_id
  where booking_id = p_booking_id and ended_at is null;
end;
$$;

create function private.start_trip(p_booking_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform 1 from public.bookings where id = p_booking_id for update;

  update public.bookings
  set status = 'on_trip', status_note = null
  where id = p_booking_id
    and status = 'assigned'
    and (id in (select private.my_assigned_booking_ids()) or private.is_admin());

  if not found then
    raise sqlstate 'PT404' using message = 'No assigned booking found';
  end if;
end;
$$;

create function private.complete_trip(p_booking_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform 1 from public.bookings where id = p_booking_id for update;

  update public.bookings
  set status = 'completed', status_note = null
  where id = p_booking_id
    and status = 'on_trip'
    and (id in (select private.my_assigned_booking_ids()) or private.is_admin());

  if not found then
    raise sqlstate 'PT404' using message = 'No trip in progress found';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Customer actions
-- ---------------------------------------------------------------------------------------------

-- Customers can cancel until the trip starts. An admin can also cancel a trip in progress.
create function private.cancel_booking(p_booking_id uuid, p_reason text)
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
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Trip contact details
-- ---------------------------------------------------------------------------------------------

-- The only way customers and drivers see each other's phone numbers, and only while the booking
-- is assigned or on trip. Before and after that the numbers are hidden, except from admins.
create function private.trip_details(p_booking_id uuid)
returns table (
  customer_name text,
  customer_phone text,
  driver_name text,
  driver_phone text,
  vehicle_registration text,
  vehicle_model text,
  amount_due numeric
)
language sql stable security definer
set search_path = ''
as $$
  with trip as (
    select
      b.id,
      b.customer_id,
      b.fare_amount,
      private.is_admin() or b.status in ('assigned', 'on_trip') as contacts_open
    from public.bookings b
    where b.id = p_booking_id
      and (
        b.customer_id = private.active_user_id()
        or b.id in (select private.my_assigned_booking_ids())
        or private.is_admin()
      )
  )
  select
    case when t.contacts_open then c.full_name end,
    case when t.contacts_open then c.phone end,
    d.full_name,
    case when t.contacts_open then d.phone end,
    v.registration_number,
    v.model,
    t.fare_amount - coalesce(
      (select sum(p.amount) from public.payments p where p.booking_id = t.id and p.status = 'received'),
      0
    )
  from trip t
  join public.profiles c on c.id = t.customer_id
  left join public.booking_assignments a on a.booking_id = t.id and a.ended_at is null
  left join public.drivers d on d.id = a.driver_id
  left join public.vehicles v on v.id = a.vehicle_id;
$$;

-- ---------------------------------------------------------------------------------------------
-- Driver invites: a supplier adds a driver by phone number, then the driver accepts.
-- ---------------------------------------------------------------------------------------------

create function private.my_driver_invites()
returns table (driver_id uuid, supplier_name text)
language sql stable security definer
set search_path = ''
as $$
  select d.id, s.business_name
  from public.drivers d
  join public.suppliers s on s.id = d.supplier_id and s.status = 'approved'
  join public.profiles me on me.id = private.active_user_id() and me.phone = d.phone
  where d.profile_id is null
    and d.is_active
    and private.my_role() = 'customer';
$$;

create function private.accept_driver_invite(p_driver_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.drivers
  set profile_id = private.active_user_id()
  where id = p_driver_id
    and id in (select i.driver_id from private.my_driver_invites() i);

  if not found then
    raise sqlstate 'PT404' using message = 'Invite not found';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Notifications on this phone
-- ---------------------------------------------------------------------------------------------

create function private.register_push_token(p_token text, p_platform public.device_platform)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_user_id uuid := private.active_user_id();
begin
  if v_user_id is null then
    raise insufficient_privilege using message = 'Please sign in again';
  end if;

  insert into public.push_tokens (token, profile_id, platform)
  values (p_token, v_user_id, p_platform)
  on conflict (token) do update
  set profile_id = excluded.profile_id, platform = excluded.platform;
end;
$$;

grant execute on function
  private.confirm_booking, private.assign_booking, private.unassign_booking,
  private.set_trip_crew, private.start_trip, private.complete_trip,
  private.cancel_booking, private.trip_details,
  private.my_driver_invites, private.accept_driver_invite, private.register_push_token
to authenticated;

-- ---------------------------------------------------------------------------------------------
-- The complete list of actions the app can call.
-- ---------------------------------------------------------------------------------------------

create function public.my_role()
returns text language sql stable set search_path = ''
as $$ select private.my_role(); $$;

create function public.confirm_booking(booking_id uuid, fare numeric)
returns void language sql set search_path = ''
as $$ select private.confirm_booking(booking_id, fare); $$;

create function public.assign_booking(
  booking_id uuid, supplier_id uuid, driver_id uuid default null, vehicle_id uuid default null
)
returns void language sql set search_path = ''
as $$ select private.assign_booking(booking_id, supplier_id, driver_id, vehicle_id); $$;

create function public.unassign_booking(booking_id uuid, reason text default null)
returns void language sql set search_path = ''
as $$ select private.unassign_booking(booking_id, reason); $$;

create function public.set_trip_crew(booking_id uuid, driver_id uuid, vehicle_id uuid)
returns void language sql set search_path = ''
as $$ select private.set_trip_crew(booking_id, driver_id, vehicle_id); $$;

create function public.start_trip(booking_id uuid)
returns void language sql set search_path = ''
as $$ select private.start_trip(booking_id); $$;

create function public.complete_trip(booking_id uuid)
returns void language sql set search_path = ''
as $$ select private.complete_trip(booking_id); $$;

create function public.cancel_booking(booking_id uuid, reason text default null)
returns void language sql set search_path = ''
as $$ select private.cancel_booking(booking_id, reason); $$;

create function public.trip_details(booking_id uuid)
returns table (
  customer_name text, customer_phone text, driver_name text, driver_phone text,
  vehicle_registration text, vehicle_model text, amount_due numeric
)
language sql stable set search_path = ''
as $$ select * from private.trip_details(booking_id); $$;

create function public.my_driver_invites()
returns table (driver_id uuid, supplier_name text)
language sql stable set search_path = ''
as $$ select * from private.my_driver_invites(); $$;

create function public.accept_driver_invite(driver_id uuid)
returns void language sql set search_path = ''
as $$ select private.accept_driver_invite(driver_id); $$;

create function public.register_push_token(token text, platform public.device_platform)
returns void language sql set search_path = ''
as $$ select private.register_push_token(token, platform); $$;

grant execute on function
  public.my_role, public.confirm_booking, public.assign_booking, public.unassign_booking,
  public.set_trip_crew, public.start_trip, public.complete_trip, public.cancel_booking,
  public.trip_details, public.my_driver_invites, public.accept_driver_invite,
  public.register_push_token
to authenticated;
