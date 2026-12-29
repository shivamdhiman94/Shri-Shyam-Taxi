-- Step 7. Reports for admins, by day in Indian time, and the export behind the CSV and PDF files.
-- docs/STEPS-3-7.md explains how to apply and undo this.
--
-- What is counted when, so that nothing is counted twice:
--   bookings, trip types, vehicles   on the day the booking was posted
--   completed and cancelled trips    on the day that happened. Both happen at most once for a booking
--   money received or refunded       on the day of the payment, as recorded by an admin
-- A fare is what a trip costs. Only recorded payments count as received.

create function private.require_range(p_from date, p_to date)
returns void
language plpgsql immutable
set search_path = ''
as $$
begin
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 366 then
    raise sqlstate 'PT400' using message = 'Choose a range of at most one year';
  end if;
end;
$$;

create function private.admin_report(p_from date, p_to date, p_period text)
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
    ended as (
      select h.booking_id, h.status, b.fare_amount as fare, a.supplier_id, a.driver_id, a.vehicle_id, coalesce((
        select sum(p.amount) from public.payments p where p.booking_id = h.booking_id and p.status = 'received'
      ), 0) as received
      from public.booking_status_history h
      join public.bookings b on b.id = h.booking_id and b.status = h.status
      left join public.booking_assignments a on a.booking_id = h.booking_id and a.ended_at is null
      where h.status in ('completed', 'cancelled')
        and h.created_at >= v_start and h.created_at < v_end
        -- A change of the fare also writes a line, but not after the end.
        and not exists (
          select 1 from public.booking_status_history e
          where e.booking_id = h.booking_id and e.status = h.status and e.id < h.id
        )
    ),
    paid as (
      select * from public.payments where paid_at >= v_start and paid_at < v_end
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
      'fares_recorded', (select coalesce(sum(fare_amount), 0) from posted where status not in ('cancelled', 'expired')),
      'completed', (select count(*) from ended where status = 'completed'),
      'completed_fares', (select coalesce(sum(fare), 0) from ended where status = 'completed'),
      'cancelled', (select count(*) from ended where status = 'cancelled'),
      'received', (select coalesce(sum(amount), 0) from paid where status = 'received'),
      'received_cash', (select coalesce(sum(amount), 0) from paid where status = 'received' and method = 'cash'),
      'received_upi', (select coalesce(sum(amount), 0) from paid where status = 'received' and method = 'upi'),
      'refunded', (select coalesce(sum(amount), 0) from paid where status = 'refunded'),
      -- Completed trips of this range that are not fully paid, whenever the payments came.
      'unpaid_trips', (select count(*) from ended where status = 'completed' and received < fare),
      'unpaid', (select coalesce(sum(fare - received), 0) from ended where status = 'completed' and received < fare),
      'suppliers', (
        select coalesce(jsonb_agg(to_jsonb(x) order by x.fares desc, x.name), '[]')
        from (
          select s.business_name as name,
            count(*) filter (where e.status = 'completed') as completed,
            count(*) filter (where e.status = 'cancelled') as cancelled,
            coalesce(sum(e.fare) filter (where e.status = 'completed'), 0) as fares,
            coalesce(sum(e.received) filter (where e.status = 'completed'), 0) as received
          from ended e join public.suppliers s on s.id = e.supplier_id group by s.id, s.business_name
        ) as x
      ),
      'drivers', (
        select coalesce(jsonb_agg(to_jsonb(x) order by x.completed desc, x.name), '[]')
        from (
          select d.full_name as name, s.business_name as supplier,
            count(*) filter (where e.status = 'completed') as completed,
            count(*) filter (where e.status = 'cancelled') as cancelled
          from ended e
          join public.drivers d on d.id = e.driver_id
          join public.suppliers s on s.id = d.supplier_id
          group by d.id, d.full_name, s.business_name
        ) as x
      )
    )
  );
end;
$$;

-- The bookings posted in a range, for a file. Leaves the names and numbers of customers out, because a file can be
-- passed on. Needs a fresh code, and every export is written to the activity log.
create function private.export_bookings(p_from date, p_to date)
returns table (
  booking_number bigint, posted_at timestamptz, status public.booking_status, trip_type public.trip_type,
  vehicle text, pickup_address text, drop_address text, pickup_at timestamptz, return_at timestamptz,
  supplier text, driver text, fare numeric, received_cash numeric, received_upi numeric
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
    b.return_at, s.business_name, d.full_name, b.fare_amount,
    coalesce(sum(p.amount) filter (where p.method = 'cash'), 0),
    coalesce(sum(p.amount) filter (where p.method = 'upi'), 0)
  from public.bookings b
  join public.vehicle_types t on t.id = b.vehicle_type_id
  left join public.booking_assignments a on a.booking_id = b.id and a.ended_at is null
  left join public.suppliers s on s.id = a.supplier_id
  left join public.drivers d on d.id = a.driver_id
  left join public.payments p on p.booking_id = b.id and p.status = 'received'
  where b.created_at >= p_from::timestamp at time zone 'Asia/Kolkata'
    and b.created_at < (p_to + 1)::timestamp at time zone 'Asia/Kolkata'
  group by b.id, t.name, s.business_name, d.full_name
  order by b.booking_number;
end;
$$;

revoke all on function private.require_range, private.admin_report, private.export_bookings
from public, anon, authenticated, service_role;
grant execute on function private.admin_report, private.export_bookings to authenticated;

create function public.admin_report(from_date date, to_date date, period text default 'day')
returns jsonb language sql stable set search_path = ''
as $$ select private.admin_report(from_date, to_date, period); $$;

create function public.export_bookings(from_date date, to_date date)
returns table (
  booking_number bigint, posted_at timestamptz, status public.booking_status, trip_type public.trip_type,
  vehicle text, pickup_address text, drop_address text, pickup_at timestamptz, return_at timestamptz,
  supplier text, driver text, fare numeric, received_cash numeric, received_upi numeric
)
language sql set search_path = ''
as $$ select * from private.export_bookings(from_date, to_date); $$;

revoke all on function public.admin_report, public.export_bookings from public, anon, authenticated, service_role;
grant execute on function public.admin_report, public.export_bookings to authenticated;
