-- 2 of 2. The direct marketplace: drivers offer a price, the customer chooses one, and pays in the app after the trip.
-- docs/MARKETPLACE.md explains it, and how to apply it.
--
--   pending      open for offers of drivers
--   assigned     the customer chose a driver; both see each other's number
--   on_trip      the driver started
--   payment_due  the driver ended the trip, the customer has to pay
--   completed    paid. The platform keeps its fee, the rest is for the driver
--
-- There are no suppliers any more. Every driver works alone: the row in "suppliers" is now the driver's account, with
-- the application and its status, and its id is the id of the person. "drivers" holds the licence, "vehicles" the car.
-- Admins look at new drivers once and at complaints, and they can block people. They set no fares and assign nobody.

-- ---------------------------------------------------------------------------------------------
-- What the former way of booking left behind
-- ---------------------------------------------------------------------------------------------

update public.bookings
set status = 'cancelled', status_note = 'Cancelled because booking works in a new way now. Please book again.'
where status in ('confirmed', 'assigned', 'on_trip');
-- Nobody is a driver of someone else any more. They can apply on their own.
update public.drivers set is_active = false where is_active;
update public.vehicles set is_active = false where is_active;
update public.suppliers set status = 'rejected' where status <> 'rejected';

drop function
  public.confirm_booking, public.set_fare, public.assign_booking, public.unassign_booking, public.set_trip_crew,
  public.crew_for, public.my_driver_invites, public.accept_driver_invite, public.complete_trip, public.my_earnings;
drop function
  private.confirm_booking, private.set_fare, private.assign_booking, private.unassign_booking, private.set_trip_crew,
  private.crew_for, private.accept_driver_invite, private.my_driver_invites, private.complete_trip,
  private.my_earnings, private.require_usable_crew;

-- Nobody changes a booking, a fare or a payment by hand any more, so the rules for that go as well.
drop trigger guard_fare on public.bookings;
drop trigger guard_new_times on public.bookings;
drop trigger notify_trip_change on public.bookings;
drop function private.guard_fare, private.guard_new_times, private.notify_trip_change;
drop policy "Only admins edit trip details and fare" on public.bookings;
revoke update on public.bookings from authenticated;
drop policy "Only admins record payments" on public.payments;
drop policy "Only admins refund or void a received payment" on public.payments;
revoke insert, update on public.payments from authenticated;

-- Drivers change their account, licence and car only with the actions below.
drop policy "Customers apply to become a supplier; admins add any" on public.suppliers;
drop policy "Edit own pending application; admins edit and approve" on public.suppliers;
drop policy "Suppliers add own drivers; admins add any" on public.drivers;
drop policy "Suppliers edit own drivers; admins edit all" on public.drivers;
drop policy "Suppliers add own vehicles; admins add any" on public.vehicles;
drop policy "Suppliers edit own vehicles; admins edit all" on public.vehicles;
revoke insert, update on public.suppliers, public.drivers, public.vehicles from authenticated;

drop policy "Customers book for themselves; admins book for any customer" on public.bookings;
create policy "Customers book for themselves"
on public.bookings for insert to authenticated
with check (
  customer_id = (select private.active_user_id())
  and (select private.my_role()) = 'customer'
  and pickup_at > now()
  and exists (
    select 1 from public.vehicle_types t where t.id = bookings.vehicle_type_id and t.is_active
  )
);

-- ---------------------------------------------------------------------------------------------
-- Settings. Only the owner changes them, in the Supabase dashboard.
-- ---------------------------------------------------------------------------------------------

create table private.settings (
  id boolean primary key default true,
  -- In rupees, taken from the fare of every paid trip.
  platform_fee numeric(10, 2) not null default 40,
  -- Lets customers "pay" without money. Only for test projects, never where real people book.
  test_payments boolean not null default false,
  created_at timestamptz not null default now(),
  constraint settings_one_row check (id),
  constraint settings_fee_range check (platform_fee >= 0 and platform_fee < 10000)
);
insert into private.settings default values;
alter table private.settings enable row level security;
revoke all on private.settings from anon, authenticated, service_role;

create function private.app_rules()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select jsonb_build_object('platform_fee', platform_fee, 'test_payments', test_payments) from private.settings;
$$;

-- Whether a text has a character that can be seen. The same rule as for the reason for cancelling.
create function private.has_text(p_text text)
returns boolean
language sql immutable
set search_path = ''
as $$
  select coalesce(p_text, '')
    ~ '[^\s\u0085\u00A0\u00AD\u1680\u180E\u2000-\u200F\u2028-\u202F\u205F-\u2064\u3000\uFEFF]';
$$;

-- ---------------------------------------------------------------------------------------------
-- Becoming a driver
-- ---------------------------------------------------------------------------------------------

alter table public.suppliers
  -- "<person>/<name>" in the private bucket "driver-papers".
  add column licence_photo text,
  add column car_photo text,
  -- Why an admin refused or suspended the account. The driver reads it.
  add column decision_note text,
  add constraint suppliers_papers_folder check (
    starts_with(licence_photo, id || '/') and starts_with(car_photo, id || '/')
  ),
  add constraint suppliers_decision_note_length check (char_length(decision_note) <= 500);
comment on table public.suppliers is 'The account of a driver, with the application and its status.';

-- One licence belongs to one driver.
create unique index drivers_licence_key on public.drivers (license_number) where is_active;

-- Also while the application waits, so that the person can correct it.
create policy "See own licence"
on public.drivers for select to authenticated
using (profile_id = (select private.active_user_id()) and supplier_id = profile_id);
create policy "See own car"
on public.vehicles for select to authenticated
using (supplier_id = (select private.active_user_id()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('driver-papers', 'driver-papers', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create function private.may_add_paper(p_name text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select split_part(p_name, '/', 1) = private.active_user_id()::text
    and (
      select count(*) from storage.objects
      where bucket_id = 'driver-papers' and split_part(name, '/', 1) = split_part(p_name, '/', 1)
    ) < 20;
$$;
create policy "See own papers; admins see all"
on storage.objects for select to authenticated
using (
  bucket_id = 'driver-papers'
  and (split_part(name, '/', 1) = (select private.active_user_id())::text or (select private.is_admin()))
);
create policy "Add own papers"
on storage.objects for insert to authenticated
with check (bucket_id = 'driver-papers' and private.may_add_paper(name));

create or replace function private.my_role()
returns text
language sql stable security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from private.admins where profile_id = (select auth.uid())) then 'admin'
    when private.my_driver_id() is not null then 'driver'
    when private.active_user_id() is not null then 'customer'
  end;
$$;

create function private.has_open_trip(p_person uuid)
returns boolean
language sql stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.booking_assignments a
    join public.bookings b on b.id = a.booking_id
    where a.ended_at is null and a.supplier_id = p_person and b.status in ('assigned', 'on_trip', 'payment_due')
  );
$$;

-- Applies, corrects the application, or changes the licence or car of an approved driver. An admin has to look at it
-- each time, and until then the person gets no trips.
create function private.apply_as_driver(
  p_name text, p_city text, p_licence text, p_licence_until date,
  p_vehicle_type text, p_registration text, p_model text, p_licence_photo text, p_car_photo text
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := private.active_user_id();
  v_phone text;
  v_old public.suppliers;
  v_driver_id uuid;
  v_licence text := upper(btrim(p_licence));
  v_registration text := upper(regexp_replace(p_registration, '[^A-Za-z0-9]', '', 'g'));
begin
  if v_me is null or exists (select 1 from private.admins where profile_id = v_me) then
    raise insufficient_privilege using message = 'You cannot do this';
  end if;
  -- The same lock as in choose_offer, so that no trip arrives while the car changes.
  perform pg_advisory_xact_lock(hashtextextended('driver-account:' || v_me, 0));

  select * into v_old from public.suppliers where id = v_me for update;
  if v_old.status = 'suspended' then
    raise sqlstate 'PT409' using message = 'Your driver account is suspended. Please contact support';
  end if;
  if private.has_open_trip(v_me) then
    raise sqlstate 'PT409' using message = 'Finish your open trips first';
  end if;
  if not (private.has_text(p_name) and private.has_text(p_city) and private.has_text(v_licence)
    and private.has_text(v_registration)) then
    raise sqlstate 'PT400' using message = 'Fill in all details';
  end if;
  if p_licence_until is null or p_licence_until < (now() at time zone 'Asia/Kolkata')::date then
    raise sqlstate 'PT400' using message = 'The licence has expired';
  end if;
  if not exists (select 1 from public.vehicle_types where id = p_vehicle_type and is_active) then
    raise sqlstate 'PT400' using message = 'Choose a vehicle type';
  end if;
  if (
    select count(*) from storage.objects
    where bucket_id = 'driver-papers' and name in (p_licence_photo, p_car_photo)
      and split_part(name, '/', 1) = v_me::text
  ) <> 2 then
    raise sqlstate 'PT400' using message = 'Add a photo of the licence and of the registration certificate';
  end if;
  if exists (
    select 1 from public.drivers where license_number = v_licence and is_active and supplier_id <> v_me
  ) then
    raise sqlstate 'PT409' using message = 'This licence is already used by another driver';
  end if;
  if exists (
    select 1 from public.vehicles where registration_number = v_registration and is_active and supplier_id <> v_me
  ) then
    raise sqlstate 'PT409' using message = 'This vehicle is already used by another driver';
  end if;

  select phone into v_phone from public.profiles where id = v_me;
  update public.profiles set full_name = btrim(p_name) where id = v_me and full_name is distinct from btrim(p_name);

  insert into public.suppliers (id, business_name, city, licence_photo, car_photo)
  values (v_me, btrim(p_name), btrim(p_city), p_licence_photo, p_car_photo)
  on conflict (id) do update
  set business_name = excluded.business_name, city = excluded.city, licence_photo = excluded.licence_photo,
    car_photo = excluded.car_photo, status = 'pending', decision_note = null;

  -- Photos that were replaced.
  insert into private.files_to_delete (bucket_id, name)
  select 'driver-papers', o.name from storage.objects o
  where o.bucket_id = 'driver-papers' and split_part(o.name, '/', 1) = v_me::text
    and o.name not in (p_licence_photo, p_car_photo)
  on conflict do nothing;

  -- A former record under a supplier stays switched off.
  select id into v_driver_id from public.drivers where supplier_id = v_me and profile_id = v_me;
  if v_driver_id is null then
    insert into public.drivers (supplier_id, profile_id, full_name, phone, license_number, license_expires_on)
    values (v_me, v_me, btrim(p_name), v_phone, v_licence, p_licence_until);
  else
    update public.drivers
    set full_name = btrim(p_name), phone = v_phone, license_number = v_licence, license_expires_on = p_licence_until,
      is_active = true
    where id = v_driver_id;
  end if;

  -- A driver has one car. A former one stays in the records of its trips.
  update public.vehicles set is_active = false
  where supplier_id = v_me and is_active
    and (registration_number, vehicle_type_id) is distinct from (v_registration, p_vehicle_type);
  update public.vehicles set model = nullif(btrim(p_model), '') where supplier_id = v_me and is_active;
  if not found then
    insert into public.vehicles (supplier_id, vehicle_type_id, registration_number, model)
    values (v_me, p_vehicle_type, v_registration, nullif(btrim(p_model), ''));
  end if;

  -- Prices for the former car mean nothing any more.
  update public.booking_offers set status = 'withdrawn'
  where status = 'open' and driver_id in (select id from public.drivers where supplier_id = v_me);
end;
$$;

-- "p_from" is the status the admin saw, so that two admins do not decide against each other.
create function private.decide_driver(
  p_driver uuid, p_from public.supplier_status, p_to public.supplier_status, p_note text
)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  if (p_from, p_to) not in (
    ('pending', 'approved'), ('pending', 'rejected'), ('approved', 'suspended'), ('suspended', 'approved')
  ) then
    raise sqlstate 'PT400' using message = 'This decision is not possible';
  end if;
  if p_to <> 'approved' and not private.has_text(p_note) then
    raise sqlstate 'PT400' using message = 'Give the driver a reason';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('driver-account:' || p_driver, 0));
  if p_to = 'approved' and not exists (
    select 1
    from public.suppliers s
    join public.drivers d on d.supplier_id = s.id and d.profile_id = s.id and d.is_active
    join public.vehicles v on v.supplier_id = s.id and v.is_active
    where s.id = p_driver and s.licence_photo is not null and s.car_photo is not null
  ) then
    raise sqlstate 'PT409' using message = 'The licence or the car is missing';
  end if;

  update public.suppliers
  set status = p_to, decision_note = case when p_to <> 'approved' then btrim(p_note) end
  where id = p_driver and status = p_from;
  if not found then
    raise sqlstate 'PT409' using message = 'Someone else decided about this already';
  end if;
end;
$$;

create function private.trips_done(p_person uuid)
returns bigint
language sql stable
set search_path = ''
as $$
  select count(*)
  from public.booking_assignments a
  join public.bookings b on b.id = a.booking_id
  where a.ended_at is null and a.supplier_id = p_person and b.status = 'completed';
$$;

create function private.admin_drivers(p_status public.supplier_status)
returns table (
  id uuid, name text, city text, status public.supplier_status, phone text, blocked boolean, licence text,
  licence_until date, vehicle_type_id text, registration text, model text, licence_photo text, car_photo text,
  photo text, note text, since timestamptz, trips bigint, complaints bigint
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_admin();
  return query
  select s.id, s.business_name, s.city, s.status, p.phone, p.status = 'blocked', d.license_number,
    d.license_expires_on, v.vehicle_type_id, v.registration_number, v.model, s.licence_photo, s.car_photo,
    d.photo_path, s.decision_note, s.created_at, private.trips_done(s.id),
    (select count(*) from public.complaints c where c.against_id = s.id)
  from public.suppliers s
  -- Deleted accounts have no number.
  join public.profiles p on p.id = s.id and p.phone is not null
  left join public.drivers d on d.supplier_id = s.id and d.profile_id = s.id and d.is_active
  left join public.vehicles v on v.supplier_id = s.id and v.is_active
  where p_status is null or s.status = p_status
  order by s.updated_at desc
  limit 500;
end;
$$;

-- The picture that customers see. It was uploaded to "driver-photos" before.
create function private.set_my_photo(p_path text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_driver_id uuid := private.my_driver_id();
  v_old text;
begin
  select photo_path into v_old from public.drivers where id = v_driver_id for update;
  if not found then
    raise sqlstate 'PT404' using message = 'No driver account found';
  end if;
  if not exists (select 1 from storage.objects where bucket_id = 'driver-photos' and name = p_path) then
    raise sqlstate 'PT400' using message = 'The photo was not uploaded';
  end if;
  update public.drivers set photo_path = p_path where id = v_driver_id;
  insert into private.files_to_delete (bucket_id, name)
  select 'driver-photos', v_old where v_old is not null and v_old <> p_path
  on conflict do nothing;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Offers
-- ---------------------------------------------------------------------------------------------

-- What the platform keeps of this trip. Fixed when the customer chooses, so a later change of the setting does not count.
alter table public.bookings
  add column platform_fee numeric(10, 2),
  add constraint bookings_fee_range check (platform_fee >= 0 and platform_fee < fare_amount);
comment on column public.bookings.fare_amount is 'In rupees. The price of the driver whom the customer chose.';

create table public.booking_offers (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  driver_id uuid not null references public.drivers (id) on delete restrict,
  vehicle_id uuid not null references public.vehicles (id) on delete restrict,
  price numeric(10, 2) not null,
  note text,
  status public.offer_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint booking_offers_one_for_each_driver_key unique (booking_id, driver_id),
  constraint booking_offers_price_range check (price > 0 and price <= 1000000 and price = trunc(price)),
  constraint booking_offers_note_length check (char_length(note) <= 200)
);
create index booking_offers_driver_id_idx on public.booking_offers (driver_id, status);
create index booking_offers_vehicle_id_idx on public.booking_offers (vehicle_id);
create trigger set_updated_at before update on public.booking_offers
  for each row execute function private.set_updated_at();
alter table public.booking_offers enable row level security;
revoke all on public.booking_offers from anon, authenticated;
grant select on public.booking_offers to authenticated;
-- Customers get the offers with the names from the action booking_offers.
create policy "Drivers read own offers; admins read all"
on public.booking_offers for select to authenticated
using (driver_id = (select private.my_driver_id()) or (select private.is_admin()));

-- The bookings a driver can offer a price for: open, with their type of car, and not their own. The customer's name and
-- number are left out.
create function private.open_bookings(p_search text, p_mine boolean, p_before bigint, p_size integer, p_id uuid)
returns table (
  id uuid, booking_number bigint, trip_type public.trip_type, vehicle_type_id text, pickup_address text,
  drop_address text, pickup_at timestamptz, return_at timestamptz, notes text, created_at timestamptz,
  offers bigint, my_price numeric, my_note text, my_offer public.offer_status
)
language sql stable security definer
set search_path = ''
as $$
  select b.id, b.booking_number, b.trip_type, b.vehicle_type_id, b.pickup_address, b.drop_address, b.pickup_at,
    b.return_at, b.notes, b.created_at,
    (select count(*) from public.booking_offers x where x.booking_id = b.id and x.status = 'open'),
    o.price, o.note, o.status
  from public.drivers me
  join public.vehicles v on v.supplier_id = me.supplier_id and v.is_active
  join public.bookings b on b.vehicle_type_id = v.vehicle_type_id
  left join public.booking_offers o on o.booking_id = b.id and o.driver_id = me.id
  where me.id = private.my_driver_id()
    and b.status = 'pending'
    and b.pickup_at > now()
    and b.customer_id <> me.profile_id
    and o.status is distinct from 'left'
    and (p_id is null or b.id = p_id)
    and (coalesce(p_mine, false) = false or o.status = 'open')
    and (p_before is null or b.booking_number < p_before)
    -- "strpos" takes the text as it is, so "%" and "_" have no special meaning.
    and (
      not private.has_text(p_search)
      or strpos(lower(b.pickup_address), lower(btrim(p_search))) > 0
      or strpos(lower(b.drop_address), lower(btrim(p_search))) > 0
    )
  order by b.booking_number desc
  limit least(greatest(coalesce(p_size, 20), 1), 100);
$$;

-- Offers a price, or changes it.
create function private.make_offer(p_booking_id uuid, p_price numeric, p_note text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_driver_id uuid := private.my_driver_id();
  v_vehicle_id uuid;
begin
  -- Waits for a customer who chooses someone at this moment.
  perform 1 from public.bookings where id = p_booking_id and status = 'pending' for share;
  select v.id into v_vehicle_id
  from private.open_bookings(null, false, null, 1, p_booking_id) b
  join public.drivers d on d.id = v_driver_id
  join public.vehicles v on v.supplier_id = d.supplier_id and v.is_active;
  if v_vehicle_id is null then
    raise sqlstate 'PT404' using message = 'This booking is no longer open';
  end if;
  if p_price is null or p_price <> trunc(p_price) or p_price > 1000000
    or p_price <= (select platform_fee from private.settings) then
    raise sqlstate 'PT400' using message = 'Enter a price in whole rupees that is higher than the platform fee';
  end if;
  perform private.require_ready_driver(p_booking_id, v_driver_id);
  if exists (select 1 from private.crew_conflicts(p_booking_id, v_driver_id, v_vehicle_id)) then
    raise sqlstate 'PT409' using message = 'You already have a trip at that time';
  end if;

  insert into public.booking_offers (booking_id, driver_id, vehicle_id, price, note)
  values (p_booking_id, v_driver_id, v_vehicle_id, p_price, nullif(btrim(p_note), ''))
  on conflict (booking_id, driver_id) do update
  set vehicle_id = excluded.vehicle_id, price = excluded.price, note = excluded.note, status = 'open';
end;
$$;

create function private.withdraw_offer(p_booking_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform 1 from public.bookings where id = p_booking_id for share;
  update public.booking_offers set status = 'withdrawn'
  where booking_id = p_booking_id and driver_id = private.my_driver_id() and status = 'open';
  if not found then
    raise sqlstate 'PT404' using message = 'This offer can no longer be taken back';
  end if;
end;
$$;

-- The offers a customer can choose from, the cheapest first. Without the number of the driver and the car.
create function private.booking_offers(p_booking_id uuid)
returns table (
  id uuid, driver_name text, driver_photo text, vehicle_type_id text, vehicle_model text, price numeric, note text,
  trips bigint, driver_since timestamptz, created_at timestamptz
)
language sql stable security definer
set search_path = ''
as $$
  select o.id, d.full_name, d.photo_path, v.vehicle_type_id, v.model, o.price, o.note, private.trips_done(s.id),
    s.created_at, o.updated_at
  from public.bookings b
  join public.booking_offers o on o.booking_id = b.id and o.status = 'open'
  join public.drivers d on d.id = o.driver_id and d.is_active and d.is_available
  join public.suppliers s on s.id = d.supplier_id and s.status = 'approved'
  join public.profiles p on p.id = s.id and p.status = 'active'
  join public.vehicles v on v.id = o.vehicle_id and v.is_active
  where b.id = p_booking_id
    and b.status = 'pending'
    and (b.customer_id = private.active_user_id() or private.is_admin())
    and not exists (select 1 from private.crew_conflicts(b.id, d.id, v.id))
  order by o.price, o.updated_at;
$$;

-- For the list of bookings of a customer.
create function private.my_offer_counts()
returns table (booking_id uuid, offers bigint)
language sql stable security definer
set search_path = ''
as $$
  select b.id, (select count(*) from private.booking_offers(b.id))
  from public.bookings b
  where b.customer_id = private.active_user_id() and b.status = 'pending' and b.pickup_at > now();
$$;

-- "p_price" is what the customer saw. If the driver changed it meanwhile, nothing happens.
create function private.choose_offer(p_offer_id uuid, p_price numeric)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_offer public.booking_offers;
  v_person uuid;
begin
  select b.* into v_booking
  from public.bookings b
  where b.id = (select o.booking_id from public.booking_offers o where o.id = p_offer_id)
    and b.customer_id = private.active_user_id()
    and b.status = 'pending'
    and b.pickup_at > now()
  for update;
  if not found then
    raise sqlstate 'PT404' using message = 'This booking is no longer open';
  end if;

  -- Waits for a driver who changes the car, and for an admin who decides about them.
  select d.supplier_id into v_person
  from public.booking_offers o join public.drivers d on d.id = o.driver_id where o.id = p_offer_id;
  perform pg_advisory_xact_lock(hashtextextended('driver-account:' || v_person, 0));

  select o.* into v_offer
  from public.booking_offers o
  join public.drivers d on d.id = o.driver_id and d.is_active
  join public.suppliers s on s.id = d.supplier_id and s.status = 'approved'
  join public.profiles p on p.id = s.id and p.status = 'active'
  join public.vehicles v on v.id = o.vehicle_id and v.is_active
  where o.id = p_offer_id and o.status = 'open'
  for update of o;
  if not found then
    raise sqlstate 'PT409' using message = 'This driver is no longer available';
  end if;
  if v_offer.price is distinct from p_price then
    raise sqlstate 'PT409' using message = 'The driver changed the price. Please look at it again';
  end if;
  perform private.require_ready_driver(v_booking.id, v_offer.driver_id);
  perform private.require_free_crew(v_booking.id, v_offer.driver_id, v_offer.vehicle_id);

  insert into public.booking_assignments (booking_id, supplier_id, driver_id, vehicle_id, assigned_by, accepted_at)
  values (v_booking.id, v_person, v_offer.driver_id, v_offer.vehicle_id, auth.uid(), now());
  update public.bookings
  set status = 'assigned', status_note = null, fare_amount = v_offer.price,
    platform_fee = (select platform_fee from private.settings)
  where id = v_booking.id;

  update public.booking_offers set status = 'chosen' where id = v_offer.id;
  update public.booking_offers set status = 'lost' where booking_id = v_booking.id and status = 'open';
  -- The driver cannot be in two places at once.
  update public.booking_offers o set status = 'withdrawn'
  where o.driver_id = v_offer.driver_id and o.status = 'open'
    and exists (select 1 from private.crew_conflicts(o.booking_id, o.driver_id, null));
end;
$$;

-- Takes the driver off a booking that has not started, and opens it for other drivers again.
create function private.reopen_booking(p_booking_id uuid, p_reason text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_driver_id uuid;
begin
  update public.booking_assignments set ended_at = now()
  where booking_id = p_booking_id and ended_at is null
  returning driver_id into v_driver_id;
  update public.booking_offers set status = 'left' where booking_id = p_booking_id and driver_id = v_driver_id;
  update public.bookings
  set status = 'pending', status_note = p_reason, fare_amount = null, platform_fee = null
  where id = p_booking_id;
end;
$$;

create function private.give_back_trip(p_booking_id uuid, p_reason text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform 1 from public.bookings
  where id = p_booking_id and status = 'assigned' and id in (
    select a.booking_id from public.booking_assignments a
    where a.ended_at is null and a.driver_id = private.my_driver_id()
  )
  for update;
  if not found then
    raise sqlstate 'PT404' using message = 'This trip can no longer be given back';
  end if;
  if not private.has_text(p_reason) then
    raise sqlstate 'PT400' using message = 'Give the customer a reason';
  end if;
  perform private.reopen_booking(p_booking_id, btrim(p_reason));
end;
$$;

-- An offer ends together with its booking.
create function private.close_offers()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.booking_offers set status = 'lost' where booking_id = new.id and status = 'open';
  return null;
end;
$$;
create trigger close_offers after update on public.bookings
  for each row when (old.status = 'pending' and new.status in ('cancelled', 'expired'))
  execute function private.close_offers();

-- A blocked or suspended person cannot go on. Trips on the road and unpaid ones stay, an admin looks at those.
create function private.drop_open_work()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_booking uuid;
begin
  update public.booking_offers set status = 'withdrawn'
  where status = 'open' and driver_id in (select id from public.drivers where supplier_id = new.id);
  for v_booking in
    select b.id from public.bookings b
    join public.booking_assignments a on a.booking_id = b.id and a.ended_at is null
    where b.status = 'assigned' and a.supplier_id = new.id
    order by b.id
    for update of b
  loop
    perform private.reopen_booking(v_booking, 'The driver is no longer available');
  end loop;
  if tg_table_name = 'profiles' then
    update public.bookings set status = 'cancelled', status_note = 'The customer is no longer available'
    where customer_id = new.id and status in ('pending', 'assigned');
  end if;
  return null;
end;
$$;
create trigger drop_open_work after update on public.profiles
  for each row when (old.status = 'active' and new.status = 'blocked') execute function private.drop_open_work();
create trigger drop_open_work after update on public.suppliers
  for each row when (old.status = 'approved' and new.status = 'suspended') execute function private.drop_open_work();

-- ---------------------------------------------------------------------------------------------
-- The way of a booking
-- ---------------------------------------------------------------------------------------------

create or replace function private.enforce_booking_status()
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
    ('pending', 'assigned'), ('pending', 'cancelled'), ('pending', 'expired'),
    ('assigned', 'pending'), ('assigned', 'on_trip'), ('assigned', 'cancelled'),
    ('on_trip', 'payment_due'), ('on_trip', 'cancelled'),
    ('payment_due', 'completed'), ('payment_due', 'cancelled')
  ) then
    raise exception 'A booking cannot go from % to %', old.status, new.status;
  end if;

  select * into v_assignment
  from public.booking_assignments
  where booking_id = new.id and ended_at is null;

  if new.status = 'pending' and v_assignment.id is not null then
    raise exception 'End the current assignment first';
  end if;
  if new.status in ('assigned', 'on_trip', 'payment_due', 'completed')
    and (v_assignment.driver_id is null or v_assignment.vehicle_id is null) then
    raise exception 'The booking has no driver';
  end if;
  if new.status = 'completed' and new.fare_amount is distinct from (
    select sum(amount) from public.payments where booking_id = new.id and status = 'received'
  ) then
    raise exception 'The booking is not paid';
  end if;

  return new;
end;
$$;

-- As before, and also: an unpaid trip counts, and it has to be paid before the next booking.
create or replace function private.limit_open_bookings()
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

  if exists (select 1 from public.bookings where customer_id = new.customer_id and status = 'payment_due') then
    raise sqlstate 'PT409' using message = 'Please pay for your last trip first';
  end if;
  if (
    select count(*) from public.bookings
    where customer_id = new.customer_id
      and (
        status in ('assigned', 'on_trip')
        -- After the pickup time it only waits to be marked as expired.
        or (status = 'pending' and pickup_at > now())
      )
  ) >= 5 then
    raise sqlstate 'PT409' using message = 'You already have 5 open bookings';
  end if;

  return new;
end;
$$;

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
      (customer_id = private.active_user_id() and status in ('pending', 'assigned'))
      -- An admin can also end a trip on the road, or one that will never be paid.
      or (private.is_admin() and status in ('pending', 'assigned', 'on_trip', 'payment_due'))
    );

  if not found then
    raise sqlstate 'PT404' using message = 'No booking found that you can cancel';
  end if;
  -- The error also undoes the change above.
  if not private.has_text(p_reason) and not private.is_admin() then
    raise sqlstate 'PT400' using message = 'Give a reason for cancelling';
  end if;
end;
$$;

create or replace function private.expire_bookings()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_expired integer;
begin
  update public.bookings
  set status = 'expired', status_note = 'No driver was chosen before the pickup time'
  where status = 'pending' and pickup_at <= now();
  get diagnostics v_expired = row_count;

  insert into private.booking_expiry_runs (expired) values (v_expired);
  delete from private.booking_expiry_runs where ran_at < now() - interval '30 days';
  return v_expired;
end;
$$;

-- The driver ends the trip. It is completed when the customer has paid.
create function private.end_trip(p_booking_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  perform 1 from public.bookings where id = p_booking_id for update;

  update public.bookings
  set status = 'payment_due', status_note = null
  where id = p_booking_id
    and status = 'on_trip'
    and id in (select private.my_assigned_booking_ids());

  if not found then
    raise sqlstate 'PT404' using message = 'No trip in progress found';
  end if;
end;
$$;

-- As before. The numbers and the photo also stay until the trip is paid.
create or replace function private.trip_details(p_booking_id uuid)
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
      private.is_admin() or b.status in ('assigned', 'on_trip', 'payment_due') as contacts_open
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

create or replace function private.my_driver_photos()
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
    and b.status in ('assigned', 'on_trip', 'payment_due')
  union
  select d.photo_path
  from public.bookings b
  join public.booking_offers o on o.booking_id = b.id and o.status = 'open'
  join public.drivers d on d.id = o.driver_id
  where d.photo_path is not null and b.customer_id = private.active_user_id() and b.status = 'pending';
$$;

-- ---------------------------------------------------------------------------------------------
-- Payment
-- ---------------------------------------------------------------------------------------------

alter table public.payments
  -- The number of the payment company, or "test-..." without money.
  add column provider_reference text unique,
  add column platform_fee numeric(10, 2),
  add column driver_amount numeric(10, 2),
  add constraint payments_provider_reference_length check (char_length(provider_reference) between 3 and 100),
  add constraint payments_online_is_split check (
    (method = 'online') = (provider_reference is not null and platform_fee is not null and driver_amount is not null)
  ),
  add constraint payments_split_adds_up check (platform_fee >= 0 and platform_fee + driver_amount = amount);
comment on table public.payments is 'Payments in the app. Old ones were recorded by an admin.';

-- The same payment twice changes nothing, because payment companies repeat their messages.
create function private.settle(p_booking_id uuid, p_amount numeric, p_reference text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_booking public.bookings;
begin
  select * into v_booking from public.bookings where id = p_booking_id for update;
  if exists (select 1 from public.payments where provider_reference = p_reference and booking_id = p_booking_id) then
    return;
  end if;
  if v_booking.status is distinct from 'payment_due' then
    raise sqlstate 'PT409' using message = 'This trip does not wait for a payment';
  end if;
  if p_amount is distinct from v_booking.fare_amount then
    raise sqlstate 'PT409' using message = 'The amount is not the price of the trip';
  end if;
  insert into public.payments (booking_id, amount, method, provider_reference, platform_fee, driver_amount)
  values (
    p_booking_id, p_amount, 'online', p_reference, v_booking.platform_fee, p_amount - v_booking.platform_fee
  );
  update public.bookings set status = 'completed', status_note = null where id = p_booking_id;
end;
$$;

-- Only for the server function that gets the messages of the payment company.
create function private.record_online_payment(p_booking_id uuid, p_amount numeric, p_reference text)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
  if p_reference is null or starts_with(p_reference, 'test-') then
    raise sqlstate 'PT400' using message = 'The number of the payment is missing';
  end if;
  perform private.settle(p_booking_id, p_amount, p_reference);
end;
$$;

-- Pays without money, where the owner allowed that.
create function private.pay_test(p_booking_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_fare numeric;
begin
  if not (select test_payments from private.settings) then
    raise sqlstate 'PT409' using message = 'Online payment is not set up yet';
  end if;
  select fare_amount into v_fare from public.bookings
  where id = p_booking_id and customer_id = private.active_user_id() and status = 'payment_due'
  for update;
  if not found then
    raise sqlstate 'PT404' using message = 'This trip does not wait for a payment';
  end if;
  perform private.settle(p_booking_id, v_fare, 'test-' || p_booking_id);
end;
$$;

-- A driver's paid trips.
create function private.my_earnings(p_from date, p_to date)
returns table (booking_number bigint, paid_at timestamptz, fare numeric, platform_fee numeric, driver_amount numeric)
language sql stable security definer
set search_path = ''
as $$
  select b.booking_number, p.paid_at, p.amount, p.platform_fee, p.driver_amount
  from public.booking_assignments a
  join public.bookings b on b.id = a.booking_id and b.status = 'completed'
  join public.payments p on p.booking_id = b.id and p.status = 'received' and p.method = 'online'
  where a.ended_at is null
    and a.driver_id = private.my_driver_id()
    and p.paid_at >= p_from::timestamp at time zone 'Asia/Kolkata'
    and p.paid_at < (p_to + 1)::timestamp at time zone 'Asia/Kolkata'
  order by p.paid_at desc;
$$;

-- ---------------------------------------------------------------------------------------------
-- Complaints
-- ---------------------------------------------------------------------------------------------

create table public.complaints (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings (id) on delete cascade,
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  against_id uuid not null references public.profiles (id) on delete cascade,
  reason text not null,
  details text,
  status text not null default 'open',
  -- What the admin did, and what the reporter may read about it.
  outcome text,
  answer text,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint complaints_reason check (reason in ('behaviour', 'unsafe', 'late', 'price', 'payment', 'other')),
  constraint complaints_details_length check (char_length(details) <= 1000),
  constraint complaints_answer_length check (char_length(answer) <= 500),
  constraint complaints_status check (status in ('open', 'closed')),
  constraint complaints_outcome check (outcome in ('none', 'warned', 'blocked')),
  constraint complaints_closed check ((status = 'closed') = (outcome is not null and closed_at is not null)),
  constraint complaints_two_people check (reporter_id <> against_id)
);
create unique index complaints_one_open_key on public.complaints (booking_id, reporter_id) where status = 'open';
create index complaints_booking_id_idx on public.complaints (booking_id);
create index complaints_reporter_id_idx on public.complaints (reporter_id);
create index complaints_against_id_idx on public.complaints (against_id);
create index complaints_status_idx on public.complaints (status, created_at desc);
create trigger set_updated_at before update on public.complaints
  for each row execute function private.set_updated_at();
create trigger log_admin_activity after insert or update or delete on public.complaints
  for each row execute function private.log_admin_activity();
alter table public.complaints enable row level security;
revoke all on public.complaints from anon, authenticated;
grant select on public.complaints to authenticated;
-- The other person never learns who complained.
create policy "Read own complaints; admins read all"
on public.complaints for select to authenticated
using (reporter_id = (select private.active_user_id()) or (select private.is_admin()));

-- The customer reports the driver of the booking, also one who gave it back. The driver reports the customer.
create function private.report_problem(p_booking_id uuid, p_reason text, p_details text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := private.active_user_id();
  v_customer uuid;
  v_driver uuid;
begin
  select b.customer_id into v_customer from public.bookings b where b.id = p_booking_id;
  if v_customer = v_me then
    select a.supplier_id into v_driver from public.booking_assignments a
    where a.booking_id = p_booking_id order by a.assigned_at desc limit 1;
  else
    select a.supplier_id into v_driver from public.booking_assignments a
    where a.booking_id = p_booking_id and a.supplier_id = v_me limit 1;
  end if;
  if v_me is null or v_driver is null then
    raise sqlstate 'PT404' using message = 'You had no trip together';
  end if;
  if p_reason is null or p_reason not in ('behaviour', 'unsafe', 'late', 'price', 'payment', 'other') then
    raise sqlstate 'PT400' using message = 'Choose what went wrong';
  end if;
  if p_reason = 'other' and not private.has_text(p_details) then
    raise sqlstate 'PT400' using message = 'Please describe what happened';
  end if;

  insert into public.complaints (booking_id, reporter_id, against_id, reason, details)
  values (
    p_booking_id, v_me, case when v_customer = v_me then v_driver else v_customer end, p_reason,
    nullif(btrim(p_details), '')
  )
  on conflict (booking_id, reporter_id) where status = 'open' do nothing;
  if not found then
    raise sqlstate 'PT409' using message = 'We already work on your complaint about this booking';
  end if;
  perform private.notify_admins(
    'New complaint', 'Someone reported a problem with a booking.', 'complaint:' || p_booking_id || ':' || v_me || ':'
      || extract(epoch from now()), p_booking_id
  );
end;
$$;

create function private.admin_complaints(p_open boolean, p_before timestamptz, p_size integer)
returns table (
  id uuid, booking_id uuid, booking_number bigint, reason text, details text, status text, outcome text, answer text,
  created_at timestamptz, closed_at timestamptz, reporter_id uuid, reporter_name text, reporter_phone text,
  reporter_is_customer boolean, against_id uuid, against_name text, against_phone text, against_blocked boolean,
  against_complaints bigint, against_warnings bigint
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_admin();
  return query
  select c.id, c.booking_id, b.booking_number, c.reason, c.details, c.status, c.outcome, c.answer, c.created_at,
    c.closed_at, r.id, r.full_name, r.phone, b.customer_id = r.id, a.id, a.full_name, a.phone, a.status = 'blocked',
    (select count(*) from public.complaints x where x.against_id = a.id),
    (select count(*) from public.complaints x where x.against_id = a.id and x.outcome = 'warned')
  from public.complaints c
  join public.bookings b on b.id = c.booking_id
  join public.profiles r on r.id = c.reporter_id
  join public.profiles a on a.id = c.against_id
  where (p_open is null or (c.status = 'open') = p_open)
    and (p_before is null or c.created_at < p_before)
  order by c.created_at desc
  limit least(greatest(coalesce(p_size, 20), 1), 100);
end;
$$;

-- "none" only closes it, "warned" tells the other person, "blocked" also ends their access.
create function private.decide_complaint(p_id uuid, p_outcome text, p_answer text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_complaint public.complaints;
begin
  perform private.require_admin();
  if p_outcome is null or p_outcome not in ('none', 'warned', 'blocked') then
    raise sqlstate 'PT400' using message = 'Choose what to do';
  end if;
  select * into v_complaint from public.complaints where id = p_id and status = 'open' for update;
  if not found then
    raise sqlstate 'PT409' using message = 'Someone else closed this complaint already';
  end if;
  if p_outcome <> 'none' and v_complaint.against_id = auth.uid() then
    raise insufficient_privilege using message = 'You cannot do this';
  end if;

  update public.complaints
  set status = 'closed', outcome = p_outcome, answer = nullif(btrim(p_answer), ''), closed_at = now()
  where id = p_id;
  if p_outcome = 'blocked' then
    -- Needs a fresh code, like every block.
    update public.profiles set status = 'blocked' where id = v_complaint.against_id and status = 'active';
  elsif p_outcome = 'warned' then
    perform private.notify(
      v_complaint.against_id, 'general', 'Warning',
      'We got a complaint about you. Please be polite and keep to the agreement, or your account can be blocked.',
      'warning:' || p_id
    );
  end if;
  perform private.notify(
    v_complaint.reporter_id, 'booking', 'Your complaint', 'We looked at your complaint. Open the booking to read more.',
    'complaint:' || p_id, v_complaint.booking_id
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Chat: a customer with the chosen driver, and everyone with support
-- ---------------------------------------------------------------------------------------------

create or replace function private.is_chat_open(p_conversation_id uuid)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.conversations c
    left join public.bookings b on b.id = c.booking_id
    left join public.booking_assignments a on a.booking_id = c.booking_id and a.ended_at is null
    where c.id = p_conversation_id
      and case c.kind
        when 'support' then true
        when 'customer_driver' then b.status in ('assigned', 'on_trip', 'payment_due') and a.driver_id = c.driver_id
        else false
      end
  );
$$;

create or replace function private.open_chat(p_kind public.chat_kind, p_booking_id uuid, p_person_id uuid)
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
  elsif p_kind = 'customer_driver' then
    select b.id, a.driver_id into v_row.booking_id, v_row.driver_id
    from public.bookings b
    join public.booking_assignments a on a.booking_id = b.id and a.ended_at is null
    where b.id = p_booking_id
      and b.status in ('assigned', 'on_trip', 'payment_due')
      and (b.customer_id = v_me or a.driver_id = private.my_driver_id());
    if not found then
      raise sqlstate 'PT404' using message = 'No such chat';
    end if;
  else
    raise sqlstate 'PT404' using message = 'No such chat';
  end if;

  insert into public.conversations (kind, booking_id, support_user_id, driver_id)
  values (v_row.kind, v_row.booking_id, v_row.support_user_id, v_row.driver_id)
  on conflict do nothing;
  select id into v_id from public.conversations c
  where c.kind = v_row.kind
    and c.booking_id is not distinct from v_row.booking_id
    and c.support_user_id is not distinct from v_row.support_user_id
    and c.driver_id is not distinct from v_row.driver_id
    and c.supplier_id is null;
  return v_id;
end;
$$;

-- As before. The name of the customer also stays until the trip is paid.
create or replace function private.my_chats(p_before timestamptz, p_size integer, p_id uuid)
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
        when b.status in ('assigned', 'on_trip', 'payment_due') then coalesce(customer.full_name, 'Customer')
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
-- Notifications. As before, no names, places, numbers of people or prices.
-- ---------------------------------------------------------------------------------------------

create or replace function private.notify_booking_change()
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
  v_driver uuid;
begin
  select * into v_booking from public.bookings where id = new.booking_id;
  v_name := 'Booking ' || v_booking.booking_number;
  select * into v_before from public.booking_status_history
  where booking_id = new.booking_id and id < new.id order by id desc limit 1;
  if v_before.status is not distinct from new.status then
    return null;
  end if;

  v_text := case new.status
    when 'pending' then case
      when v_before.status = 'assigned' then 'Your driver cannot come. Other drivers can send you offers again.'
      else 'Your booking is posted. Drivers will send you offers.'
    end
    when 'on_trip' then 'Your trip has started.'
    when 'payment_due' then 'Your trip has ended. Please pay in the app.'
    when 'completed' then 'We received your payment. Thank you.'
    when 'cancelled' then 'This booking is cancelled.'
    when 'expired' then 'No driver was chosen in time. Please book again.'
  end;
  if v_text is not null then
    perform private.notify(v_booking.customer_id, 'booking', v_name, v_text, v_key, v_booking.id);
  end if;

  if new.status = 'pending' then
    -- Drivers on duty with this type of car, who did not give this trip back themselves.
    perform private.notify(
      s.id, 'booking', 'New booking', 'Someone needs a car like yours. Open the app to offer a price.', v_key,
      v_booking.id
    )
    from public.suppliers s
    join public.profiles p on p.id = s.id and p.status = 'active'
    join public.drivers d on d.supplier_id = s.id and d.profile_id = s.id and d.is_active and d.is_available
    join public.vehicles v on v.supplier_id = s.id and v.is_active and v.vehicle_type_id = v_booking.vehicle_type_id
    where s.status = 'approved'
      and s.id <> v_booking.customer_id
      and not exists (
        select 1 from public.booking_offers o
        where o.booking_id = v_booking.id and o.driver_id = d.id and o.status = 'left'
      );
  elsif new.status in ('cancelled', 'completed') then
    select supplier_id into v_driver from public.booking_assignments
    where booking_id = new.booking_id and ended_at is null;
    perform private.notify(
      v_driver, 'booking', v_name,
      case new.status when 'completed' then 'The customer has paid.' else 'This booking is cancelled.' end,
      v_key, v_booking.id
    );
  end if;
  return null;
end;
$$;

-- The customer chose this driver, and the steps before the trip.
create or replace function private.notify_assignment()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_name text;
begin
  if new.ended_at is not null then
    return null;
  end if;
  select * into v_booking from public.bookings where id = new.booking_id;
  v_name := 'Booking ' || v_booking.booking_number;
  if tg_op = 'INSERT' then
    perform private.notify(new.supplier_id, 'booking', v_name, 'The customer chose you. Open the app to see the trip.',
      'assigned:' || new.id, new.booking_id);
    return null;
  end if;
  if old.arriving_at is null and new.arriving_at is not null then
    perform private.notify(v_booking.customer_id, 'booking', v_name, 'Your driver is on the way to the pickup.',
      'arriving:' || new.id, new.booking_id);
  end if;
  if old.arrived_at is null and new.arrived_at is not null then
    perform private.notify(v_booking.customer_id, 'booking', v_name, 'Your driver has arrived at the pickup.',
      'arrived:' || new.id, new.booking_id);
  end if;
  return null;
end;
$$;

create function private.notify_offer()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_booking public.bookings;
  v_person uuid;
begin
  select * into v_booking from public.bookings where id = new.booking_id;
  if new.status = 'open' then
    perform private.notify(
      v_booking.customer_id, 'booking', 'Booking ' || v_booking.booking_number,
      'A driver sent you an offer. Open the app to see it.', 'offer:' || new.id || ':' || new.price, v_booking.id
    );
  elsif new.status = 'lost' then
    select supplier_id into v_person from public.drivers where id = new.driver_id;
    -- Without the booking, which the driver cannot open any more.
    perform private.notify(
      v_person, 'booking', 'Booking ' || v_booking.booking_number, 'This booking is no longer open for offers.',
      'lost:' || new.id || ':' || extract(epoch from now())
    );
  end if;
  return null;
end;
$$;
create trigger notify_new_offer after insert on public.booking_offers
  for each row execute function private.notify_offer();
create trigger notify_offer_change after update on public.booking_offers
  for each row when (old.status is distinct from new.status or old.price is distinct from new.price)
  execute function private.notify_offer();

create or replace function private.notify_application()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if new.status = 'pending' then
    perform private.notify_admins(
      'New driver', 'Someone wants to become a driver. Please check the papers.',
      'application:' || new.id || ':' || extract(epoch from now())
    );
  else
    perform private.notify(new.id, 'general', 'Driver account', case new.status
      when 'approved' then 'You can work as a driver now.'
      when 'rejected' then 'We could not accept your papers. Open the app to see why.'
      else 'Your driver account is suspended. Open the app to see why.'
    end, 'supplier:' || new.id || ':' || new.status || ':' || extract(epoch from now()));
  end if;
  return null;
end;
$$;

-- Nobody has to look for drivers any more. What stays is clearing old jobs.
create or replace function private.alert_admins()
returns void
language sql
set search_path = ''
as $$ delete from private.push_jobs where created_at < now() - interval '7 days' $$;

-- ---------------------------------------------------------------------------------------------
-- Numbers and reports
-- ---------------------------------------------------------------------------------------------

create or replace function private.my_dashboard()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_role text := private.my_role();
  v_id uuid := private.active_user_id();
  v_driver_id uuid := private.my_driver_id();
  v_month date := date_trunc('month', now() at time zone 'Asia/Kolkata')::date;
begin
  if v_role = 'admin' then
    if not private.is_admin() then
      return '{}';
    end if;
    return jsonb_build_object(
      'applications', (select count(*) from public.suppliers where status = 'pending'),
      'complaints', (select count(*) from public.complaints where status = 'open'),
      'active', (
        select count(*) from public.bookings where status in ('pending', 'assigned', 'on_trip', 'payment_due')
      )
    );
  elsif v_role = 'driver' then
    return (
      select jsonb_build_object(
        'open', (
          select count(*) from public.bookings b
          join public.vehicles v on v.supplier_id = v_id and v.is_active and v.vehicle_type_id = b.vehicle_type_id
          where b.status = 'pending' and b.pickup_at > now() and b.customer_id <> v_id
        ),
        'active', count(*) filter (where b.status in ('assigned', 'on_trip', 'payment_due')),
        'completed', count(*) filter (where b.status = 'completed'),
        'month_earned', (
          select coalesce(sum(e.driver_amount), 0) from private.my_earnings(v_month, v_month + 31) e
        ),
        'available', (select is_available from public.drivers where id = v_driver_id)
      )
      from public.booking_assignments a
      join public.bookings b on b.id = a.booking_id
      where a.ended_at is null and a.driver_id = v_driver_id
    );
  end if;
  return (
    select jsonb_build_object(
      'active', count(*) filter (where status in ('pending', 'assigned', 'on_trip', 'payment_due')),
      'completed', count(*) filter (where status = 'completed'),
      'total', count(*)
    ) from public.bookings where customer_id = v_id
  );
end;
$$;

create or replace function private.admin_dashboard()
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_today timestamptz := date_trunc('day', now(), 'Asia/Kolkata');
begin
  perform private.require_admin();
  return jsonb_build_object(
    'statuses', (
      select jsonb_object_agg(s.status, (select count(*) from public.bookings b where b.status = s.status))
      from unnest(enum_range(null::public.booking_status)) as s (status)
    ),
    'total', (select count(*) from public.bookings),
    'posted_today', (select count(*) from public.bookings where created_at >= v_today),
    'pickups_today', (
      select count(*) from public.bookings
      where pickup_at >= v_today and pickup_at < v_today + interval '1 day' and status not in ('cancelled', 'expired')
    ),
    -- Everyone with an account who is not an approved driver or an admin. Deleted accounts have no number.
    'customers', (
      select count(*) from public.profiles p
      where p.phone is not null
        and not exists (select 1 from public.suppliers s where s.id = p.id and s.status = 'approved')
        and not exists (select 1 from private.admins a where a.profile_id = p.id)
    ),
    'drivers', (
      select count(*) from public.suppliers s join public.profiles p on p.id = s.id
      where s.status = 'approved' and p.status = 'active'
    ),
    'applications', (select count(*) from public.suppliers where status = 'pending'),
    'complaints', (select count(*) from public.complaints where status = 'open'),
    'paid', (select coalesce(sum(amount), 0) from public.payments where status = 'received' and method = 'online'),
    'fees', (select coalesce(sum(platform_fee), 0) from public.payments where status = 'received'),
    'months', (
      select jsonb_agg(jsonb_build_object(
        'month', to_char(m, 'Mon'),
        'bookings', (
          select count(*) from public.bookings b
          where b.created_at >= m at time zone 'Asia/Kolkata'
            and b.created_at < (m + interval '1 month') at time zone 'Asia/Kolkata'
        )
      ) order by m)
      from generate_series(
        date_trunc('month', now() at time zone 'Asia/Kolkata') - interval '4 months',
        date_trunc('month', now() at time zone 'Asia/Kolkata'), interval '1 month'
      ) as m
    )
  );
end;
$$;

create or replace function private.admin_report(p_from date, p_to date, p_period text)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_start timestamptz := p_from::timestamp at time zone 'Asia/Kolkata';
  v_end timestamptz := (p_to + 1)::timestamp at time zone 'Asia/Kolkata';
begin
  perform private.require_admin();
  perform private.require_range(p_from, p_to);
  if p_period is null or p_period not in ('day', 'week', 'month') then
    raise sqlstate 'PT400' using message = 'Choose day, week or month';
  end if;

  return (
    with posted as (
      select * from public.bookings where created_at >= v_start and created_at < v_end
    ),
    -- Each of these happens at most once for a booking.
    ended as (
      select h.booking_id, h.status, a.supplier_id
      from public.booking_status_history h
      join public.bookings b on b.id = h.booking_id and b.status = h.status
      left join public.booking_assignments a on a.booking_id = h.booking_id and a.ended_at is null
      where h.status in ('completed', 'cancelled') and h.created_at >= v_start and h.created_at < v_end
    ),
    paid as (
      select * from public.payments
      where paid_at >= v_start and paid_at < v_end and status = 'received' and method = 'online'
    )
    select jsonb_build_object(
      'posted', (select count(*) from posted),
      'statuses', (
        select jsonb_object_agg(s.status, (select count(*) from posted p where p.status = s.status))
        from unnest(enum_range(null::public.booking_status)) as s (status)
      ),
      'trips', jsonb_build_object(
        'one_way', (select count(*) from posted where trip_type = 'one_way'),
        'round_trip', (select count(*) from posted where trip_type = 'round_trip')
      ),
      'vehicles', (
        select coalesce(jsonb_agg(jsonb_build_object('name', name, 'bookings', n) order by n desc, name), '[]')
        from (
          select t.name, count(*) as n
          from posted p join public.vehicle_types t on t.id = p.vehicle_type_id group by t.name
        ) as v
      ),
      'periods', (
        select coalesce(jsonb_agg(jsonb_build_object('start', start, 'bookings', n) order by start), '[]')
        from (
          select g.start::date as start, (
            select count(*) from posted p
            where date_trunc(p_period, p.created_at at time zone 'Asia/Kolkata') = g.start
          ) as n
          from generate_series(
            date_trunc(p_period, p_from::timestamp), date_trunc(p_period, p_to::timestamp), ('1 ' || p_period)::interval
          ) as g (start)
        ) as x
      ),
      'completed', (select count(*) from ended where status = 'completed'),
      'cancelled', (select count(*) from ended where status = 'cancelled'),
      'paid', (select coalesce(sum(amount), 0) from paid),
      'fees', (select coalesce(sum(platform_fee), 0) from paid),
      'driver_amount', (select coalesce(sum(driver_amount), 0) from paid),
      -- Now, whenever the trip was.
      'unpaid_trips', (select count(*) from public.bookings where status = 'payment_due'),
      'unpaid', (select coalesce(sum(fare_amount), 0) from public.bookings where status = 'payment_due'),
      'complaints', (select count(*) from public.complaints where created_at >= v_start and created_at < v_end),
      'drivers', (
        select coalesce(jsonb_agg(to_jsonb(x) order by x.completed desc, x.name), '[]')
        from (
          select s.business_name as name,
            count(*) filter (where e.status = 'completed') as completed,
            count(*) filter (where e.status = 'cancelled') as cancelled,
            coalesce(sum(p.driver_amount), 0) as earned
          from ended e
          join public.suppliers s on s.id = e.supplier_id
          left join public.payments p on p.booking_id = e.booking_id and p.status = 'received' and p.method = 'online'
          group by s.id, s.business_name
        ) as x
      )
    )
  );
end;
$$;

drop function public.export_bookings;
drop function private.export_bookings;
create function private.export_bookings(p_from date, p_to date)
returns table (
  booking_number bigint, posted_at timestamptz, status public.booking_status, trip_type public.trip_type,
  vehicle text, pickup_address text, drop_address text, pickup_at timestamptz, return_at timestamptz,
  driver text, fare numeric, paid numeric, platform_fee numeric, driver_amount numeric
)
language plpgsql security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  perform private.require_admin();
  perform private.require_fresh_code();
  perform private.require_range(p_from, p_to);
  insert into public.admin_activity (actor_id, action, record_type, record_key)
  values (auth.uid(), 'export', 'report', p_from || ' to ' || p_to);
  return query
  select b.booking_number, b.created_at, b.status, b.trip_type, t.name, b.pickup_address, b.drop_address, b.pickup_at,
    b.return_at, d.full_name, b.fare_amount, coalesce(sum(p.amount), 0), coalesce(sum(p.platform_fee), 0),
    coalesce(sum(p.driver_amount), 0)
  from public.bookings b
  join public.vehicle_types t on t.id = b.vehicle_type_id
  left join public.booking_assignments a on a.booking_id = b.id and a.ended_at is null
  left join public.drivers d on d.id = a.driver_id
  left join public.payments p on p.booking_id = b.id and p.status = 'received'
  where b.created_at >= p_from::timestamp at time zone 'Asia/Kolkata'
    and b.created_at < (p_to + 1)::timestamp at time zone 'Asia/Kolkata'
  group by b.id, t.name, d.full_name
  order by b.booking_number;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Deleting the account. As before, with the papers, the offers and the text of complaints.
-- ---------------------------------------------------------------------------------------------

create or replace function private.delete_my_account()
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_me uuid := private.active_user_id();
  v_drivers uuid[];
  v_chats uuid[];
begin
  -- A blocked person cannot get rid of the block this way. Support deletes the account for them.
  if v_me is null then
    raise insufficient_privilege using message = 'You cannot do this';
  end if;
  if exists (select 1 from private.admins where profile_id = v_me) then
    raise sqlstate 'PT409' using message = 'An admin account cannot be deleted in the app. Ask the owner to remove it';
  end if;

  -- The same locks as for a new booking and a new trip, so that none arrives in between.
  perform pg_advisory_xact_lock(hashtextextended('booking:' || v_me, 0));
  perform pg_advisory_xact_lock(hashtextextended('driver-account:' || v_me, 0));
  select coalesce(array_agg(d.id order by d.id), '{}') into v_drivers
  from public.drivers d where d.profile_id = v_me or d.supplier_id = v_me;
  perform pg_advisory_xact_lock(hashtextextended('driver:' || x.id, 0)) from unnest(v_drivers) as x (id);

  if exists (
    select 1 from public.bookings
    where customer_id = v_me and status in ('pending', 'assigned', 'on_trip', 'payment_due')
  ) then
    raise sqlstate 'PT409' using message = 'You still have an open booking. Cancel it, or finish and pay the trip first';
  end if;
  if private.has_open_trip(v_me) then
    raise sqlstate 'PT409' using message = 'You still have an open trip. Finish it or give it back first';
  end if;

  -- Chats, with what the other side wrote to this person.
  select coalesce(array_agg(c.id), '{}') into v_chats
  from public.conversations c
  where c.support_user_id = v_me
    or c.supplier_id = v_me
    or c.driver_id = any (v_drivers)
    or c.booking_id in (select b.id from public.bookings b where b.customer_id = v_me);

  insert into private.files_to_delete (bucket_id, name)
  select o.bucket_id, o.name
  from storage.objects o
  where (
      o.bucket_id = 'chat-images'
      and (split_part(o.name, '/', 1) = any (v_chats::text[]) or split_part(o.name, '/', 2) = v_me::text)
    )
    or (o.bucket_id = 'driver-photos' and split_part(o.name, '/', 2) = any (v_drivers::text[]))
    or (o.bucket_id = 'driver-papers' and split_part(o.name, '/', 1) = v_me::text)
  on conflict do nothing;

  delete from public.conversations where id = any (v_chats);
  -- What the person wrote in the former group chats of other people's bookings.
  delete from public.messages m using public.conversations c
  where c.id = m.conversation_id and c.kind <> 'support' and m.sender_id = v_me;
  delete from public.conversation_reads where profile_id = v_me;

  -- The records of the business stay, without the person.
  update public.bookings
  set pickup_address = 'Deleted', drop_address = 'Deleted', notes = null, status_note = null
  where customer_id = v_me;
  update public.booking_status_history h set note = null
  from public.bookings b
  where b.id = h.booking_id and h.note is not null and (b.customer_id = v_me or h.changed_by = v_me);
  update public.payments p set note = null
  from public.bookings b
  where b.id = p.booking_id and b.customer_id = v_me and p.note is not null;
  delete from public.booking_offers where driver_id = any (v_drivers);
  update public.complaints set details = null where reporter_id = v_me and details is not null;

  update public.drivers
  set profile_id = null, full_name = 'Deleted driver', phone = null, license_number = null, license_expires_on = null,
    photo_path = null, is_active = false, is_available = false
  where id = any (v_drivers);
  update public.vehicles set is_active = false where supplier_id = v_me and is_active;
  update public.suppliers
  set business_name = 'Deleted driver', city = 'Deleted', status = 'suspended', licence_photo = null,
    car_photo = null, decision_note = null
  where id = v_me;
  update public.customers set city = null where id = v_me;
  -- "Blocked" ends the access of every phone at once. Supabase Auth would accept a login for up to an hour more.
  update public.profiles set full_name = null, phone = null, status = 'blocked' where id = v_me;

  delete from public.push_tokens where profile_id = v_me;
  delete from public.notification_settings where profile_id = v_me;
  -- Last, because some of the changes above write one.
  delete from public.notifications where recipient_id = v_me;

  -- The login. Its row has to stay, because the bookings belong to it. A made-up number frees the real one.
  delete from auth.sessions where user_id = v_me;
  delete from auth.identities where user_id = v_me;
  delete from auth.one_time_tokens where user_id = v_me;
  delete from auth.mfa_factors where user_id = v_me;
  update auth.users
  set phone = 'x' || left(replace(gen_random_uuid()::text, '-', ''), 14), phone_change = '', email = null,
    encrypted_password = null, raw_user_meta_data = '{}', raw_app_meta_data = '{}', deleted_at = now()
  where id = v_me;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------------------------------

grant select, insert, update, delete on public.booking_offers, public.complaints to service_role;

revoke all on function
  private.app_rules, private.has_text, private.may_add_paper, private.has_open_trip, private.apply_as_driver,
  private.decide_driver, private.trips_done, private.admin_drivers, private.set_my_photo, private.open_bookings,
  private.make_offer, private.withdraw_offer, private.booking_offers, private.my_offer_counts, private.choose_offer,
  private.reopen_booking, private.give_back_trip, private.close_offers, private.drop_open_work, private.end_trip,
  private.settle, private.record_online_payment, private.pay_test, private.my_earnings, private.report_problem,
  private.admin_complaints, private.decide_complaint, private.notify_offer, private.export_bookings
from public, anon, authenticated, service_role;
grant execute on function
  private.app_rules, private.may_add_paper, private.apply_as_driver, private.decide_driver, private.admin_drivers,
  private.set_my_photo, private.open_bookings, private.make_offer, private.withdraw_offer, private.booking_offers,
  private.my_offer_counts, private.choose_offer, private.give_back_trip, private.end_trip, private.pay_test,
  private.my_earnings, private.report_problem, private.admin_complaints, private.decide_complaint,
  private.export_bookings
to authenticated;
grant execute on function private.record_online_payment to service_role;

create function public.app_rules()
returns jsonb language sql stable set search_path = ''
as $$ select private.app_rules(); $$;

create function public.apply_as_driver(
  name text, city text, licence text, licence_until date, vehicle_type text, registration text, model text,
  licence_photo text, car_photo text
)
returns void language sql set search_path = ''
as $$
  select private.apply_as_driver(
    name, city, licence, licence_until, vehicle_type, registration, model, licence_photo, car_photo
  );
$$;

create function public.decide_driver(
  driver uuid, from_status public.supplier_status, to_status public.supplier_status, note text default null
)
returns void language sql set search_path = ''
as $$ select private.decide_driver(driver, from_status, to_status, note); $$;

create function public.admin_drivers(only_status public.supplier_status default null)
returns table (
  id uuid, name text, city text, status public.supplier_status, phone text, blocked boolean, licence text,
  licence_until date, vehicle_type_id text, registration text, model text, licence_photo text, car_photo text,
  photo text, note text, since timestamptz, trips bigint, complaints bigint
)
language sql stable set search_path = ''
as $$ select * from private.admin_drivers(only_status); $$;

create function public.set_my_photo(path text)
returns void language sql set search_path = ''
as $$ select private.set_my_photo(path); $$;

create function public.open_bookings(
  search text default null, mine boolean default false, before bigint default null, size integer default 20,
  booking_id uuid default null
)
returns table (
  id uuid, booking_number bigint, trip_type public.trip_type, vehicle_type_id text, pickup_address text,
  drop_address text, pickup_at timestamptz, return_at timestamptz, notes text, created_at timestamptz,
  offers bigint, my_price numeric, my_note text, my_offer public.offer_status
)
language sql stable set search_path = ''
as $$ select * from private.open_bookings(search, mine, before, size, booking_id); $$;

create function public.make_offer(booking_id uuid, price numeric, note text default null)
returns void language sql set search_path = ''
as $$ select private.make_offer(booking_id, price, note); $$;

create function public.withdraw_offer(booking_id uuid)
returns void language sql set search_path = ''
as $$ select private.withdraw_offer(booking_id); $$;

create function public.booking_offers(booking_id uuid)
returns table (
  id uuid, driver_name text, driver_photo text, vehicle_type_id text, vehicle_model text, price numeric, note text,
  trips bigint, driver_since timestamptz, created_at timestamptz
)
language sql stable set search_path = ''
as $$ select * from private.booking_offers(booking_id); $$;

create function public.my_offer_counts()
returns table (booking_id uuid, offers bigint)
language sql stable set search_path = ''
as $$ select * from private.my_offer_counts(); $$;

create function public.choose_offer(offer_id uuid, price numeric)
returns void language sql set search_path = ''
as $$ select private.choose_offer(offer_id, price); $$;

create function public.give_back_trip(booking_id uuid, reason text)
returns void language sql set search_path = ''
as $$ select private.give_back_trip(booking_id, reason); $$;

create function public.end_trip(booking_id uuid)
returns void language sql set search_path = ''
as $$ select private.end_trip(booking_id); $$;

create function public.pay_test(booking_id uuid)
returns void language sql set search_path = ''
as $$ select private.pay_test(booking_id); $$;

create function public.record_online_payment(booking_id uuid, amount numeric, reference text)
returns void language sql set search_path = ''
as $$ select private.record_online_payment(booking_id, amount, reference); $$;

create function public.my_earnings(from_date date, to_date date)
returns table (booking_number bigint, paid_at timestamptz, fare numeric, platform_fee numeric, driver_amount numeric)
language sql stable set search_path = ''
as $$ select * from private.my_earnings(from_date, to_date); $$;

create function public.report_problem(booking_id uuid, reason text, details text default null)
returns void language sql set search_path = ''
as $$ select private.report_problem(booking_id, reason, details); $$;

create function public.admin_complaints(
  only_open boolean default null, before timestamptz default null, size integer default 20
)
returns table (
  id uuid, booking_id uuid, booking_number bigint, reason text, details text, status text, outcome text, answer text,
  created_at timestamptz, closed_at timestamptz, reporter_id uuid, reporter_name text, reporter_phone text,
  reporter_is_customer boolean, against_id uuid, against_name text, against_phone text, against_blocked boolean,
  against_complaints bigint, against_warnings bigint
)
language sql stable set search_path = ''
as $$ select * from private.admin_complaints(only_open, before, size); $$;

create function public.decide_complaint(complaint_id uuid, outcome text, answer text default null)
returns void language sql set search_path = ''
as $$ select private.decide_complaint(complaint_id, outcome, answer); $$;

create function public.export_bookings(from_date date, to_date date)
returns table (
  booking_number bigint, posted_at timestamptz, status public.booking_status, trip_type public.trip_type,
  vehicle text, pickup_address text, drop_address text, pickup_at timestamptz, return_at timestamptz,
  driver text, fare numeric, paid numeric, platform_fee numeric, driver_amount numeric
)
language sql set search_path = ''
as $$ select * from private.export_bookings(from_date, to_date); $$;

revoke all on function
  public.app_rules, public.apply_as_driver, public.decide_driver, public.admin_drivers, public.set_my_photo,
  public.open_bookings, public.make_offer, public.withdraw_offer, public.booking_offers, public.my_offer_counts,
  public.choose_offer, public.give_back_trip, public.end_trip, public.pay_test, public.record_online_payment,
  public.my_earnings, public.report_problem, public.admin_complaints, public.decide_complaint, public.export_bookings
from public, anon, authenticated, service_role;
grant execute on function
  public.app_rules, public.apply_as_driver, public.decide_driver, public.admin_drivers, public.set_my_photo,
  public.open_bookings, public.make_offer, public.withdraw_offer, public.booking_offers, public.my_offer_counts,
  public.choose_offer, public.give_back_trip, public.end_trip, public.pay_test,
  public.my_earnings, public.report_problem, public.admin_complaints, public.decide_complaint, public.export_bookings
to authenticated;
grant execute on function public.record_online_payment to service_role;
