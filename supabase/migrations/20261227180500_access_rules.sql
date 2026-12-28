-- 6 of 7. Access rules: who can see and change what.
--
-- Every request passes two checks:
--   Grants   which tables and columns the app may touch at all. Signed-out visitors get none.
--   Policies which rows the signed-in person may touch.
-- Booking status, assignments and roles have no grant for writing, so not even an admin can change
-- them directly. They only change through the checked actions in the next migration.

-- ---------------------------------------------------------------------------------------------
-- Helpers. They run with the owner's rights so they can look things up without exposing the
-- tables they read. Each one only answers a question about the person who is asking.
-- ---------------------------------------------------------------------------------------------

-- The signed-in person, or nothing if the account is blocked or its phone was never verified.
create function private.active_user_id()
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select id from public.profiles where id = (select auth.uid()) and status = 'active';
$$;

-- Admin rights need both: having passed the second sign-in step (authenticator app code, "aal2"),
-- and being on the private admin list with an authenticator app that still exists. Knowing or
-- taking over a phone number or a password is not enough.
create function private.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    and exists (
      select 1
      from private.admins a
      join auth.mfa_factors f on f.id = a.authenticator_id
      where a.profile_id = (select auth.uid())
        and f.user_id = a.profile_id
        and f.factor_type = 'totp'
        and f.status = 'verified'
    );
$$;

-- The signed-in person's supplier account, if an admin has approved it.
create function private.my_supplier_id()
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select id from public.suppliers
  where id = (select private.active_user_id()) and status = 'approved';
$$;

-- The signed-in person's driver record, while it is active and its supplier is in good standing.
create function private.my_driver_id()
returns uuid
language sql stable security definer
set search_path = ''
as $$
  select d.id
  from public.drivers d
  join public.suppliers s on s.id = d.supplier_id
  join public.profiles p on p.id = s.id
  where d.profile_id = (select private.active_user_id())
    and d.is_active
    and s.status = 'approved'
    and p.status = 'active';
$$;

-- The role is worked out from these records each time, so there is no role field to tamper with.
create function private.my_role()
returns text
language sql stable security definer
set search_path = ''
as $$
  select case
    when exists (select 1 from private.admins where profile_id = (select auth.uid())) then 'admin'
    when private.my_supplier_id() is not null then 'supplier'
    when private.my_driver_id() is not null then 'driver'
    when private.active_user_id() is not null then 'customer'
  end;
$$;

-- Bookings currently assigned to the signed-in supplier or driver.
create function private.my_assigned_booking_ids()
returns setof uuid
language sql stable security definer
set search_path = ''
as $$
  select booking_id
  from public.booking_assignments
  where ended_at is null
    and (
      supplier_id = (select private.my_supplier_id())
      or driver_id = (select private.my_driver_id())
    );
$$;

grant execute on function
  private.active_user_id, private.is_admin, private.my_supplier_id, private.my_driver_id,
  private.my_role, private.my_assigned_booking_ids
to authenticated;

-- ---------------------------------------------------------------------------------------------
-- People
-- ---------------------------------------------------------------------------------------------

grant select, update (full_name, status) on public.profiles to authenticated;

-- A blocked person can still read their own row, so the app can tell them they are blocked.
create policy "Read own profile; admins read all"
on public.profiles for select to authenticated
using (id = (select auth.uid()) or (select private.is_admin()));

create policy "Edit own name; admins also block and unblock"
on public.profiles for update to authenticated
using (id = (select private.active_user_id()) or (select private.is_admin()))
with check (
  (id = (select private.active_user_id()) and status = 'active')
  or (select private.is_admin())
);

grant select, update (city) on public.customers to authenticated;

create policy "Read own customer record; admins read all"
on public.customers for select to authenticated
using (id = (select private.active_user_id()) or (select private.is_admin()));

create policy "Edit own customer record; admins edit all"
on public.customers for update to authenticated
using (id = (select private.active_user_id()) or (select private.is_admin()))
with check (id = (select private.active_user_id()) or (select private.is_admin()));

grant select, insert (id, business_name, city), update (business_name, city, status)
  on public.suppliers to authenticated;

create policy "Read own supplier account; admins read all"
on public.suppliers for select to authenticated
using (id = (select private.active_user_id()) or (select private.is_admin()));

create policy "Customers apply to become a supplier; admins add any"
on public.suppliers for insert to authenticated
with check (
  (id = (select private.active_user_id()) and (select private.my_role()) = 'customer')
  or (select private.is_admin())
);

-- The last check keeps an applicant's status at "pending", so nobody can approve themselves.
create policy "Edit own pending application; admins edit and approve"
on public.suppliers for update to authenticated
using (
  (id = (select private.active_user_id()) and status = 'pending')
  or (select private.is_admin())
)
with check (
  (id = (select private.active_user_id()) and status = 'pending')
  or (select private.is_admin())
);

-- ---------------------------------------------------------------------------------------------
-- Fleet
-- ---------------------------------------------------------------------------------------------

grant select, insert (id, name, sort_order, is_active), update (name, sort_order, is_active)
  on public.vehicle_types to authenticated;

create policy "Read active vehicle types; admins read all"
on public.vehicle_types for select to authenticated
using (is_active or (select private.is_admin()));

create policy "Admins add vehicle types"
on public.vehicle_types for insert to authenticated
with check ((select private.is_admin()));

create policy "Admins edit vehicle types"
on public.vehicle_types for update to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

grant select,
  insert (supplier_id, full_name, phone, license_number, license_expires_on),
  update (full_name, phone, license_number, license_expires_on, is_active)
  on public.drivers to authenticated;

create policy "Suppliers read own drivers; drivers read self; admins read all"
on public.drivers for select to authenticated
using (
  supplier_id = (select private.my_supplier_id())
  or id = (select private.my_driver_id())
  or (select private.is_admin())
);

create policy "Suppliers add own drivers; admins add any"
on public.drivers for insert to authenticated
with check (supplier_id = (select private.my_supplier_id()) or (select private.is_admin()));

create policy "Suppliers edit own drivers; admins edit all"
on public.drivers for update to authenticated
using (supplier_id = (select private.my_supplier_id()) or (select private.is_admin()))
with check (supplier_id = (select private.my_supplier_id()) or (select private.is_admin()));

grant select,
  insert (supplier_id, vehicle_type_id, registration_number, model),
  update (vehicle_type_id, registration_number, model, is_active)
  on public.vehicles to authenticated;

create policy "Suppliers read own vehicles; admins read all"
on public.vehicles for select to authenticated
using (supplier_id = (select private.my_supplier_id()) or (select private.is_admin()));

create policy "Suppliers add own vehicles; admins add any"
on public.vehicles for insert to authenticated
with check (supplier_id = (select private.my_supplier_id()) or (select private.is_admin()));

create policy "Suppliers edit own vehicles; admins edit all"
on public.vehicles for update to authenticated
using (supplier_id = (select private.my_supplier_id()) or (select private.is_admin()))
with check (supplier_id = (select private.my_supplier_id()) or (select private.is_admin()));

-- ---------------------------------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------------------------------

grant select,
  insert (
    customer_id, trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at, return_at, notes
  ),
  update (
    trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at, return_at, notes, fare_amount
  )
  on public.bookings to authenticated;

create policy "Customers read own; supplier, driver read assigned; admins all"
on public.bookings for select to authenticated
using (
  customer_id = (select private.active_user_id())
  or id in (select private.my_assigned_booking_ids())
  or (select private.is_admin())
);

create policy "Customers book for themselves; admins book for any customer"
on public.bookings for insert to authenticated
with check (
  (
    customer_id = (select private.active_user_id())
    and (select private.my_role()) = 'customer'
    and pickup_at > now()
    and exists (
      select 1 from public.vehicle_types t where t.id = bookings.vehicle_type_id and t.is_active
    )
  )
  or (select private.is_admin())
);

create policy "Only admins edit trip details and fare"
on public.bookings for update to authenticated
using ((select private.is_admin()))
with check ((select private.is_admin()));

grant select on public.booking_assignments to authenticated;

create policy "Supplier and driver read current assignment; admins read all"
on public.booking_assignments for select to authenticated
using (
  (
    ended_at is null
    and (
      supplier_id = (select private.my_supplier_id())
      or driver_id = (select private.my_driver_id())
    )
  )
  or (select private.is_admin())
);

grant select on public.booking_status_history to authenticated;

-- The rules on "bookings" apply inside this check, so history follows the booking exactly.
create policy "Read the history of any booking you can see"
on public.booking_status_history for select to authenticated
using (
  exists (select 1 from public.bookings b where b.id = booking_status_history.booking_id)
);

grant select,
  insert (booking_id, amount, method, upi_reference, note, paid_at),
  update (status, note)
  on public.payments to authenticated;

create policy "Customers read payments on own bookings; admins read all"
on public.payments for select to authenticated
using (
  exists (
    select 1 from public.bookings b
    where b.id = payments.booking_id and b.customer_id = (select private.active_user_id())
  )
  or (select private.is_admin())
);

create policy "Only admins record payments"
on public.payments for insert to authenticated
with check ((select private.is_admin()));

create policy "Only admins refund or void a received payment"
on public.payments for update to authenticated
using (status = 'received' and (select private.is_admin()))
with check ((select private.is_admin()));

-- ---------------------------------------------------------------------------------------------
-- Notifications and chat
-- ---------------------------------------------------------------------------------------------

-- Notifications are written by the server only. The app can read them and mark them as read.
grant select, update (read_at) on public.notifications to authenticated;

create policy "Read own notifications"
on public.notifications for select to authenticated
using (recipient_id = (select private.active_user_id()));

create policy "Mark own notifications as read"
on public.notifications for update to authenticated
using (recipient_id = (select private.active_user_id()))
with check (recipient_id = (select private.active_user_id()));

grant select, delete on public.push_tokens to authenticated;

create policy "Read own devices"
on public.push_tokens for select to authenticated
using (profile_id = (select private.active_user_id()));

create policy "Remove own devices"
on public.push_tokens for delete to authenticated
using (profile_id = (select private.active_user_id()));

grant select, insert (booking_id, support_user_id) on public.conversations to authenticated;

create policy "Read own support chat and chats of bookings you can see"
on public.conversations for select to authenticated
using (
  support_user_id = (select private.active_user_id())
  or exists (select 1 from public.bookings b where b.id = conversations.booking_id)
  or (select private.is_admin())
);

create policy "Open own support chat and chats of bookings you can see"
on public.conversations for insert to authenticated
with check (
  support_user_id = (select private.active_user_id())
  or exists (select 1 from public.bookings b where b.id = conversations.booking_id)
  or (select private.is_admin())
);

grant select, insert (conversation_id, sender_id, body) on public.messages to authenticated;

create policy "Read messages in chats you can see"
on public.messages for select to authenticated
using (
  exists (select 1 from public.conversations c where c.id = messages.conversation_id)
);

-- A booking chat closes when the trip ends. After that, contact goes through support.
create policy "Send as yourself, in open chats you can see"
on public.messages for insert to authenticated
with check (
  sender_id = (select auth.uid())
  and exists (
    select 1
    from public.conversations c
    left join public.bookings b on b.id = c.booking_id
    where c.id = messages.conversation_id
      and (c.booking_id is null or b.status in ('pending', 'confirmed', 'assigned', 'on_trip'))
  )
);

-- ---------------------------------------------------------------------------------------------
-- Server code (Supabase Edge Functions using the secret key). Never used by the app.
-- ---------------------------------------------------------------------------------------------

grant select, insert, update, delete on all tables in schema public to service_role;
revoke update, delete on public.booking_status_history from service_role;
