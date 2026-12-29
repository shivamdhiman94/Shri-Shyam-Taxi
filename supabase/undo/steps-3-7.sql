-- Undoes the five migrations 20261229140000 to 20261229180000 together. docs/STEPS-3-7.md explains when.
-- Bookings, people, payments and support chats stay. What only the new features know is deleted: chats between
-- customers, suppliers and drivers, read marks, positions, trip steps, the activity log and notification settings.
-- Make a backup first. "supabase/local-test/steps-3-7.mjs" tests this file.
begin;

select cron.unschedule(jobid) from cron.job where jobname = 'alert-admins';
alter publication supabase_realtime
  drop table public.trip_locations, public.messages, public.conversation_reads, public.notifications;

-- Files already uploaded stay in the two buckets, which nobody can reach without these rules.
drop policy "See driver photos" on storage.objects;
drop policy "Suppliers add photos of their drivers" on storage.objects;
drop policy "Suppliers remove photos of their drivers" on storage.objects;
drop policy "See images in the chats you are in" on storage.objects;
drop policy "Add images to open chats you are in" on storage.objects;

-- Triggers on tables that stay ---------------------------------------------------------------------

drop trigger guard_status_change on public.profiles;
drop trigger guard_status_change on public.suppliers;
drop trigger guard_status_change on public.payments;
drop trigger guard_fare on public.bookings;
drop trigger guard_payment on public.payments;
drop trigger log_admin_activity on public.profiles;
drop trigger log_admin_activity on public.customers;
drop trigger log_admin_activity on public.suppliers;
drop trigger log_admin_activity on public.vehicle_types;
drop trigger log_admin_activity on public.drivers;
drop trigger log_admin_activity on public.vehicles;
drop trigger log_admin_activity on public.bookings;
drop trigger log_admin_activity on public.booking_assignments;
drop trigger log_admin_activity on public.payments;
drop trigger log_admin_activity on private.admins;
drop trigger guard_new_times on public.bookings;
drop trigger forget_location on public.bookings;
drop trigger forget_location on public.booking_assignments;
drop trigger forget_location on public.drivers;
drop trigger guard_message on public.messages;
drop trigger queue_push on public.notifications;
drop trigger notify_booking_change on public.booking_status_history;
drop trigger notify_trip_change on public.bookings;
drop trigger notify_assignment on public.booking_assignments;
drop trigger notify_new_application on public.suppliers;
drop trigger notify_decision on public.suppliers;
drop trigger notify_message on public.messages;

-- Rules for chats as before ------------------------------------------------------------------------

drop policy "Read the chats you are in" on public.conversations;
drop policy "Read messages in the chats you are in" on public.messages;
drop policy "Send as yourself, in open chats you are in" on public.messages;

-- New tables ---------------------------------------------------------------------------------------

drop table private.push_jobs;
drop table public.notification_settings;
drop table public.conversation_reads;
drop table public.trip_locations;
drop table public.admin_activity;

-- New functions ------------------------------------------------------------------------------------

drop function
  public.set_fare, public.admin_bookings, public.admin_dashboard, public.set_my_availability, public.advance_trip,
  public.trip_progress, public.crew_for, public.share_location, public.my_dashboard, public.my_earnings,
  public.open_chat, public.mark_chat_read, public.my_chats, public.take_push_jobs, public.finish_push_job,
  public.push_tickets_to_check, public.forget_push_token, public.admin_report, public.export_bookings;
drop function
  private.last_code_at, private.require_fresh_code, private.guard_sensitive_change, private.guard_fare,
  private.set_fare, private.guard_payment, private.log_admin_activity, private.admin_bookings,
  private.admin_dashboard, private.set_my_availability, private.busy_until, private.crew_conflicts,
  private.require_free_crew, private.require_ready_driver, private.guard_new_times, private.advance_trip,
  private.trip_progress, private.crew_for, private.share_location, private.forget_location, private.my_driver_photos,
  private.completed_at, private.my_dashboard, private.my_earnings, private.my_conversation_ids, private.is_chat_open,
  private.open_chat, private.guard_message, private.mark_chat_read, private.my_chats, private.may_add_chat_image,
  private.queue_push, private.take_push_jobs, private.finish_push_job, private.push_tickets_to_check,
  private.forget_push_token, private.notify, private.notify_admins, private.notify_booking_change,
  private.notify_trip_change, private.notify_assignment, private.notify_application, private.notify_message,
  private.clear_chat_notification, private.alert_admins, private.require_range, private.admin_report,
  private.export_bookings;

-- New columns --------------------------------------------------------------------------------------

alter table public.notifications drop column kind, drop column conversation_id, drop column event_key;

delete from public.conversations where kind not in ('support', 'booking');
update public.messages set body = 'Image' where body = '';
drop index public.messages_sender_time_idx;
alter table public.messages drop constraint messages_body_length;
alter table public.messages drop column client_id, drop column image_path;
alter table public.messages
  add constraint messages_body_length check (char_length(btrim(body)) between 1 and 2000);
drop index public.conversations_booking_id_idx, public.conversations_one_for_each_pair_key;
alter table public.conversations drop constraint conversations_sides;
alter table public.conversations drop column kind, drop column supplier_id, drop column driver_id;
alter table public.conversations
  add constraint conversations_booking_id_key unique (booking_id),
  add constraint conversations_booking_or_support check (num_nonnulls(booking_id, support_user_id) = 1);
drop type public.chat_kind;
grant insert (booking_id, support_user_id) on public.conversations to authenticated;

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

create policy "Read messages in chats you can see"
on public.messages for select to authenticated
using (
  exists (select 1 from public.conversations c where c.id = messages.conversation_id)
);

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

alter table public.booking_assignments
  drop column accepted_at, drop column arriving_at, drop column arrived_at;
drop index public.drivers_active_license_key;
alter table public.drivers drop column is_available, drop column usual_vehicle_id, drop column photo_path;
alter table public.payments drop column request_id;

-- Functions as before --------------------------------------------------------------------------------

create or replace function private.is_admin()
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

create or replace function private.assign_booking(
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

create or replace function private.set_trip_crew(p_booking_id uuid, p_driver_id uuid, p_vehicle_id uuid)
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

create or replace function private.start_trip(p_booking_id uuid)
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

-- Tells Supabase's list of migrations that these five are no longer applied.
do $$
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations
    where version in ('20261229140000', '20261229150000', '20261229160000', '20261229170000', '20261229180000');
  end if;
end;
$$;

commit;
