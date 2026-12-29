-- Step 3. The admin panel: a limited admin session, a fresh code for sensitive changes, rules for fares and payments,
-- an activity log, the list of bookings and the numbers of the dashboard.
-- docs/STEPS-3-7.md explains how to apply and undo this.

-- ---------------------------------------------------------------------------------------------
-- Admin sessions
-- ---------------------------------------------------------------------------------------------

-- When the person last entered a code from their authenticator app in this login. Supabase Auth writes and signs it.
create function private.last_code_at()
returns timestamptz
language sql stable
set search_path = ''
as $$
  select to_timestamp(max((entry ->> 'timestamp')::double precision))
  from jsonb_array_elements(
    case jsonb_typeof(auth.jwt() -> 'amr') when 'array' then auth.jwt() -> 'amr' else '[]' end
  ) as entry
  where jsonb_typeof(entry) = 'object' and entry ->> 'method' = 'totp';
$$;

-- As before, and also: the code is at most 12 hours old.
create or replace function private.is_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    and coalesce(private.last_code_at() > now() - interval '12 hours', false)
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

-- Sensitive changes need a code from the last 15 minutes.
create function private.require_fresh_code()
returns void
language plpgsql stable
set search_path = ''
as $$
begin
  if coalesce(private.last_code_at() > now() - interval '15 minutes', false) is not true then
    raise sqlstate 'PT403' using message = 'Enter a new code from the authenticator app';
  end if;
end;
$$;

-- Blocking people, deciding about suppliers and taking back a payment are sensitive. Nobody decides about their own
-- supplier account, so an admin cannot approve themselves.
create function private.guard_sensitive_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  -- The access rules refuse everyone else. They run after this.
  if private.is_admin() is not true then
    return new;
  end if;
  if tg_table_name = 'suppliers' and new.id = auth.uid() then
    raise insufficient_privilege using message = 'You cannot decide about your own supplier account';
  end if;
  perform private.require_fresh_code();
  return new;
end;
$$;

create trigger guard_status_change before update on public.profiles
  for each row when (old.status is distinct from new.status) execute function private.guard_sensitive_change();
create trigger guard_status_change before update on public.suppliers
  for each row when (old.status is distinct from new.status) execute function private.guard_sensitive_change();
create trigger guard_status_change before update on public.payments
  for each row when (old.status is distinct from new.status) execute function private.guard_sensitive_change();

-- ---------------------------------------------------------------------------------------------
-- Fares and payments
-- ---------------------------------------------------------------------------------------------

-- A fare is set when a booking is confirmed, and can change until the trip is over.
create function private.guard_fare()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status not in ('confirmed', 'assigned', 'on_trip') then
    raise sqlstate 'PT409' using message = 'The fare of this booking can no longer change';
  end if;
  return null;
end;
$$;
create trigger guard_fare after update on public.bookings
  for each row when (old.fare_amount is distinct from new.fare_amount) execute function private.guard_fare();

-- "p_old_fare" is the fare the admin saw. If another admin changed it meanwhile, nothing is overwritten.
create function private.set_fare(p_booking_id uuid, p_fare numeric, p_old_fare numeric)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_fare numeric;
begin
  perform private.require_admin();
  select fare_amount into v_fare from public.bookings
  where id = p_booking_id and status in ('confirmed', 'assigned', 'on_trip')
  for update;
  if not found then
    raise sqlstate 'PT404' using message = 'No confirmed booking found';
  end if;
  if p_fare is null then
    raise sqlstate 'PT400' using message = 'Enter a fare';
  end if;
  if v_fare is distinct from p_old_fare then
    raise sqlstate 'PT409' using message = 'The fare was changed by someone else';
  end if;
  update public.bookings set fare_amount = p_fare where id = p_booking_id;
end;
$$;

-- The app makes one id for each payment form, so that a retry cannot record the money twice.
alter table public.payments
  add column request_id uuid not null default gen_random_uuid(),
  add constraint payments_request_id_key unique (booking_id, request_id);
grant insert (request_id) on public.payments to authenticated;

-- More than the fare is a typing mistake. Payments of the same booking wait for each other.
create function private.guard_payment()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_fare numeric;
begin
  -- The access rules refuse everyone else. They run after this, and nobody else may learn what is left to pay.
  if auth.uid() is not null and private.is_admin() is not true then
    return new;
  end if;
  select fare_amount into v_fare from public.bookings where id = new.booking_id for update;
  if exists (select 1 from public.payments where booking_id = new.booking_id and request_id = new.request_id) then
    return new; -- A retry. The unique rule refuses it.
  end if;
  if new.status = 'received' and new.amount + coalesce(
    (select sum(amount) from public.payments where booking_id = new.booking_id and status = 'received'), 0
  ) > coalesce(v_fare, 0) then
    raise sqlstate 'PT409' using message = 'This is more than what is left to pay';
  end if;
  return new;
end;
$$;
create trigger guard_payment before insert on public.payments
  for each row execute function private.guard_payment();

-- ---------------------------------------------------------------------------------------------
-- Activity log
-- ---------------------------------------------------------------------------------------------

-- What admins did. Triggers write it, nobody can change or delete it through the API, and only admins read it.
create table public.admin_activity (
  id bigint generated always as identity primary key,
  -- Empty when the owner changed the admin list in the Supabase dashboard.
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  record_type text not null,
  record_key text not null,
  -- Only the values named in private.log_admin_activity. Names, numbers and addresses are never copied.
  previous jsonb,
  current jsonb,
  -- The names of all changed fields.
  changed text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index admin_activity_actor_id_idx on public.admin_activity (actor_id);
create index admin_activity_record_idx on public.admin_activity (record_type, record_key);
alter table public.admin_activity enable row level security;
revoke all on public.admin_activity from anon, authenticated, service_role;
grant select on public.admin_activity to authenticated;

create policy "Admins read the activity log"
on public.admin_activity for select to authenticated
using ((select private.is_admin()));

create function private.log_admin_activity()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_kept constant text[] := array[
    'status', 'is_active', 'is_available', 'fare_amount', 'amount', 'method', 'supplier_id', 'driver_id', 'vehicle_id',
    'ended_at', 'accepted_at', 'arriving_at', 'arrived_at'
  ];
  v_changed text[];
begin
  if tg_table_name <> 'admins' and private.is_admin() is not true then
    return null;
  end if;

  select coalesce(array_agg(key order by key), '{}') into v_changed
  from jsonb_object_keys(v_row) as key
  where tg_op = 'UPDATE' and key <> 'updated_at' and v_old -> key is distinct from v_new -> key;
  if tg_op = 'UPDATE' and v_changed = '{}' then
    return null;
  end if;

  insert into public.admin_activity (actor_id, action, record_type, record_key, previous, current, changed)
  values (
    auth.uid(),
    lower(tg_op),
    tg_table_name,
    coalesce(v_row ->> 'id', v_row ->> 'profile_id'),
    (select jsonb_object_agg(key, value) from jsonb_each(v_old)
      where key = any (v_kept) and (tg_op = 'DELETE' or key = any (v_changed))),
    (select jsonb_object_agg(key, value) from jsonb_each(v_new)
      where key = any (v_kept) and (tg_op = 'INSERT' or key = any (v_changed))),
    v_changed
  );
  return null;
end;
$$;

do $$
declare
  v_table regclass;
begin
  foreach v_table in array array[
    'public.profiles', 'public.customers', 'public.suppliers', 'public.vehicle_types', 'public.drivers',
    'public.vehicles', 'public.bookings', 'public.booking_assignments', 'public.payments', 'private.admins'
  ]::regclass[] loop
    execute format(
      'create trigger log_admin_activity after insert or update or delete on %s
         for each row execute function private.log_admin_activity()', v_table
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Lists and numbers for the admin panel
-- ---------------------------------------------------------------------------------------------

create function private.admin_bookings(
  p_search text, p_statuses public.booking_status[], p_trip public.trip_type,
  p_from date, p_to date, p_before bigint, p_size integer
)
returns table (
  id uuid, booking_number bigint, status public.booking_status, trip_type public.trip_type, vehicle_type_id text,
  pickup_address text, drop_address text, pickup_at timestamptz, return_at timestamptz, fare_amount numeric,
  notes text, created_at timestamptz, customer_id uuid, customer_name text, customer_phone text,
  supplier_id uuid, supplier_name text, driver_id uuid, driver_name text, vehicle_id uuid, vehicle_registration text,
  received numeric
)
language plpgsql stable security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_text text := lower(btrim(coalesce(p_search, '')));
  v_digits text := regexp_replace(coalesce(p_search, ''), '\D', '', 'g');
begin
  perform private.require_admin();
  return query
  select
    b.id, b.booking_number, b.status, b.trip_type, b.vehicle_type_id, b.pickup_address, b.drop_address,
    b.pickup_at, b.return_at, b.fare_amount, b.notes, b.created_at,
    c.id, c.full_name, c.phone, a.supplier_id, s.business_name, a.driver_id, d.full_name, a.vehicle_id,
    v.registration_number,
    coalesce((select sum(p.amount) from public.payments p where p.booking_id = b.id and p.status = 'received'), 0)
  from public.bookings b
  join public.profiles c on c.id = b.customer_id
  left join public.booking_assignments a on a.booking_id = b.id and a.ended_at is null
  left join public.suppliers s on s.id = a.supplier_id
  left join public.drivers d on d.id = a.driver_id
  left join public.vehicles v on v.id = a.vehicle_id
  where (
      v_text = ''
      -- "strpos" takes the text as it is, so "%" and "_" have no special meaning.
      or strpos(lower(c.full_name), v_text) > 0
      or strpos(lower(b.pickup_address), v_text) > 0
      or strpos(lower(b.drop_address), v_text) > 0
      or (v_digits <> '' and v_text ~ '^(id:?|#)?[\s0-9+-]+$'
        and (starts_with(b.booking_number::text, v_digits) or strpos(c.phone, v_digits) > 0))
    )
    and (coalesce(cardinality(p_statuses), 0) = 0 or b.status = any (p_statuses))
    and (p_trip is null or b.trip_type = p_trip)
    and (p_from is null or b.pickup_at >= p_from::timestamp at time zone 'Asia/Kolkata')
    and (p_to is null or b.pickup_at < (p_to + 1)::timestamp at time zone 'Asia/Kolkata')
    and (p_before is null or b.booking_number < p_before)
  order by b.booking_number desc
  limit least(greatest(coalesce(p_size, 20), 1), 200);
end;
$$;

create function private.admin_dashboard()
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

revoke all on function
  private.last_code_at, private.require_fresh_code, private.guard_sensitive_change, private.guard_fare,
  private.set_fare, private.guard_payment, private.log_admin_activity, private.admin_bookings, private.admin_dashboard
from public, anon, authenticated, service_role;
grant execute on function private.set_fare, private.admin_bookings, private.admin_dashboard to authenticated;

create function public.set_fare(booking_id uuid, fare numeric, old_fare numeric)
returns void language sql set search_path = ''
as $$ select private.set_fare(booking_id, fare, old_fare); $$;

create function public.admin_bookings(
  search text default null, statuses public.booking_status[] default null, trip public.trip_type default null,
  from_date date default null, to_date date default null, before bigint default null, size integer default 20
)
returns table (
  id uuid, booking_number bigint, status public.booking_status, trip_type public.trip_type, vehicle_type_id text,
  pickup_address text, drop_address text, pickup_at timestamptz, return_at timestamptz, fare_amount numeric,
  notes text, created_at timestamptz, customer_id uuid, customer_name text, customer_phone text,
  supplier_id uuid, supplier_name text, driver_id uuid, driver_name text, vehicle_id uuid, vehicle_registration text,
  received numeric
)
language sql stable set search_path = ''
as $$ select * from private.admin_bookings(search, statuses, trip, from_date, to_date, before, size); $$;

create function public.admin_dashboard()
returns jsonb language sql stable set search_path = ''
as $$ select private.admin_dashboard(); $$;

revoke all on function public.set_fare, public.admin_bookings, public.admin_dashboard
from public, anon, authenticated, service_role;
grant execute on function public.set_fare, public.admin_bookings, public.admin_dashboard to authenticated;
