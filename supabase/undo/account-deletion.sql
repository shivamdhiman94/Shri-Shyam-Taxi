-- Undoes the migration 20261230100000_account_deletion. docs/ACCOUNT-DELETION.md explains when.
-- Accounts that were deleted stay deleted: their data is gone. Files still waiting in the list below stay in the
-- storage, so let "send-push" run first. Run this before undo/steps-3-7.sql, which needs the older functions.
-- Make a backup first. "supabase/local-test/steps-3-7.mjs" tests this file.
begin;

drop function public.delete_my_account();
drop function public.files_to_delete(integer);
drop function private.delete_my_account();
drop function private.files_to_delete(integer);
drop table private.files_to_delete;

-- A driver without a number is a deleted one. The older rule wants a number, and nobody has this one.
update public.drivers set phone = '+10000000' where phone is null;
alter table public.drivers
  drop constraint drivers_active_has_phone,
  alter column phone set not null;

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
    -- Everyone with an account who is not an approved supplier, a driver or an admin.
    'customers', (
      select count(*) from public.profiles p
      where not exists (select 1 from public.suppliers s where s.id = p.id and s.status = 'approved')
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

-- In a project where the Supabase CLI applied the migration, forget it as well.
do $$
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations where version = '20261230100000';
  end if;
end;
$$;

commit;
