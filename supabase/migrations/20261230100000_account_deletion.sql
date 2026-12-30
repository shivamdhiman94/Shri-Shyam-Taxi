-- Deleting one's own account in the app, which Google and Apple require.
--
-- Bookings and payments are the records of the business and stay, but without the person: no name, number, address or
-- text. Everything else about the person goes: chats, notifications, phones, licence, photos and the login itself.
-- The same number can sign up again and then starts with a new, empty account.
-- docs/ACCOUNT-DELETION.md explains the rules, and how to apply and undo this.

-- A driver whose data was deleted has no number any more. An active one always has.
alter table public.drivers
  alter column phone drop not null,
  add constraint drivers_active_has_phone check (phone is not null or not is_active);

-- ---------------------------------------------------------------------------------------------
-- Files. The database cannot delete them itself, so the server function "send-push" does it with this list.
-- ---------------------------------------------------------------------------------------------

create table private.files_to_delete (
  bucket_id text not null,
  name text not null,
  created_at timestamptz not null default now(),
  primary key (bucket_id, name)
);
alter table private.files_to_delete enable row level security;
revoke all on private.files_to_delete from anon, authenticated, service_role;

-- Files that are gone leave the list. All others are given out again, so a failed try is repeated.
create function private.files_to_delete(p_size integer)
returns table (bucket_id text, name text)
language plpgsql security definer
set search_path = ''
as $$
begin
  delete from private.files_to_delete f
  where not exists (select 1 from storage.objects o where o.bucket_id = f.bucket_id and o.name = f.name);
  return query
    select f.bucket_id, f.name from private.files_to_delete f
    order by f.created_at, f.name
    limit least(greatest(coalesce(p_size, 100), 1), 1000);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Deleting the account
-- ---------------------------------------------------------------------------------------------

-- Everything happens or nothing does.
create function private.delete_my_account()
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
  -- A supplier's drivers were entered by the supplier and go with the account.
  select coalesce(array_agg(d.id order by d.id), '{}') into v_drivers
  from public.drivers d where d.profile_id = v_me or d.supplier_id = v_me;
  perform pg_advisory_xact_lock(hashtextextended('driver:' || x.id, 0)) from unnest(v_drivers) as x (id);

  if exists (
    select 1 from public.bookings
    where customer_id = v_me and status in ('pending', 'confirmed', 'assigned', 'on_trip')
  ) then
    raise sqlstate 'PT409' using message = 'You still have an open booking. Cancel it or finish the trip first';
  end if;
  if exists (
    select 1
    from public.booking_assignments a
    join public.bookings b on b.id = a.booking_id
    where a.ended_at is null
      and b.status in ('assigned', 'on_trip')
      and (a.supplier_id = v_me or a.driver_id = any (v_drivers))
  ) then
    raise sqlstate 'PT409' using message = 'You still have an open trip. Finish it first, or ask support to give it to someone else';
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

  update public.drivers
  set profile_id = null, full_name = 'Deleted driver', phone = null, license_number = null, license_expires_on = null,
    photo_path = null, is_active = false, is_available = false
  where id = any (v_drivers);
  update public.vehicles set is_active = false where supplier_id = v_me and is_active;
  update public.suppliers set business_name = 'Deleted supplier', city = 'Deleted', status = 'suspended'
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
-- The admin panel does not count deleted accounts. Only the first line of "customers" is new.
-- ---------------------------------------------------------------------------------------------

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
    -- Everyone with an account who is not an approved supplier, a driver or an admin. Deleted accounts have no number.
    'customers', (
      select count(*) from public.profiles p
      where p.phone is not null
        and not exists (select 1 from public.suppliers s where s.id = p.id and s.status = 'approved')
        and not exists (select 1 from public.drivers d where d.profile_id = p.id and d.is_active)
        and not exists (select 1 from private.admins a where a.profile_id = p.id)
    ),
    'suppliers', (
      select count(*) from public.suppliers s join public.profiles p on p.id = s.id
      where s.status = 'approved' and p.status = 'active'
    ),
    'applications', (select count(*) from public.suppliers where status = 'pending'),
    'drivers', (
      select count(*) from public.drivers d
      join public.suppliers s on s.id = d.supplier_id and s.status = 'approved'
      join public.profiles p on p.id = s.id and p.status = 'active'
      where d.is_active
    ),
    'received', (select coalesce(sum(amount), 0) from public.payments where status = 'received'),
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

-- ---------------------------------------------------------------------------------------------
-- Rights
-- ---------------------------------------------------------------------------------------------

revoke all on function private.files_to_delete, private.delete_my_account
from public, anon, authenticated, service_role;
grant execute on function private.delete_my_account to authenticated;
grant execute on function private.files_to_delete to service_role;

create function public.delete_my_account()
returns void language sql set search_path = ''
as $$ select private.delete_my_account(); $$;
-- Only for the server function "send-push", which uses the secret key.
create function public.files_to_delete(size integer default 100)
returns table (bucket_id text, name text)
language sql set search_path = ''
as $$ select * from private.files_to_delete(size); $$;

revoke all on function public.delete_my_account, public.files_to_delete
from public, anon, authenticated, service_role;
grant execute on function public.delete_my_account to authenticated;
grant execute on function public.files_to_delete to service_role;
