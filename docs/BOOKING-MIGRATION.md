# Booking protection on the real project

**Status, 29 December 2026: not applied to the real project `shri-shyam-taxi`. It needs the owner's approval.**

There are two files, which belong together. Both are applied to the
[test project](../supabase/test-project/README.md) only:

1. [20261229100000_booking_protection.sql](../supabase/migrations/20261229100000_booking_protection.sql)
2. [20261229120000_booking_protection_hardening.sql](../supabase/migrations/20261229120000_booking_protection_hardening.sql)
   corrects the first one. The first file stays as it is, because an applied migration
   is never edited.

## What it changes

| Change | Effect |
|---|---|
| Column `bookings.request_id`, unique for each customer | A retry of the same form cannot book twice. Existing bookings get an id of their own |
| Limit of 5 open bookings for a customer | Counts pending, confirmed, assigned and on trip. Bookings that an admin makes are not limited |
| `cancel_booking` asks customers for a reason | It needs a visible character. Admins can still cancel without one |
| `private.expire_bookings()` with a log, every 5 minutes | Pending bookings become expired after their pickup time. Nobody can call it from the app |
| Extension `pg_cron` and two jobs | `expire-bookings`, and `clean-scheduler-log`, which deletes the scheduler's own log after 7 days |

It deletes and changes no existing booking. The first run of the job expires every pending booking whose pickup time
has already passed.

**Order:** first the migration, then an app with Steps 2.1 to 2.3. The new app sends `request_id`, so without the
migration nobody can post a booking.

## Before

1. The owner approves it, with the date.
2. Note the numbers of this read-only query in the SQL editor:

   ```sql
   select count(*) as bookings,
     count(*) filter (where status = 'pending' and pickup_at <= now()) as will_expire,
     (select count(*) from pg_extension where extname = 'pg_cron') as scheduler
   from public.bookings;
   ```

3. If there are real bookings by then, make a backup first. The free plan of Supabase has none of its own.

## Apply

In the project folder, with the Supabase CLI, version 3, signed in to the owner's account:

1. `supabase link <project-ref>`, with the reference of `shri-shyam-taxi`.
2. `supabase db push --remote --dry-run` must list exactly the two files above, in this order.
   If it lists anything else, stop.
3. `supabase db push --remote` applies them. Each file is applied completely or not at all. If the second one fails,
   the first one stays: correct the second, do not undo the first.

## After

Run in the SQL editor. The first query must return two active jobs, the second at least one run that succeeded, six
minutes later at the latest. The third must return `false` twice.

```sql
select jobname, schedule, active from cron.job order by jobname;

select j.jobname, d.status, d.end_time
from cron.job_run_details d join cron.job j using (jobid) order by d.end_time desc limit 5;

select has_function_privilege('anon', 'private.expire_bookings()', 'execute'),
  has_function_privilege('authenticated', 'private.expire_bookings()', 'execute');
```

The rights of the functions: only `postgres` may run the first two, `authenticated` also the third.

```sql
select oid::regprocedure, proacl from pg_proc where oid in ('private.expire_bookings()'::regprocedure,
  'private.limit_open_bookings()'::regprocedure, 'private.cancel_booking(uuid,text)'::regprocedure);
```

The number of bookings must be the same as before, and `supabase db advisors --remote --level info` must show no errors
or warnings. Do not run the test files of the test project there: they make and delete data.

## Known limits

- The limit of 5 counts right with the isolation level "read committed", which the web API uses. With "repeatable read"
  it could be passed. People who use the app cannot choose the level. Do not change it for the project or its roles.
- Applying the first file locks `bookings` for a moment.
- The first file cannot run twice. The CLI remembers what is applied. The second file can.

## If something goes wrong

**Only the expiry is wrong:** stop it. Everything else keeps working.

```sql
select cron.unschedule('expire-bookings');
```

A booking that expired cannot become pending again, because the status rules forbid it. The customer books again.

**Undo everything:** put this into a new migration file. Never edit or delete the applied one. Do this only while no
app with Steps 2.1 to 2.3 is in use, because that app then cannot post. No booking is lost, but the log of the runs is.

It works with one or both files applied, and also when the expiry was stopped before. `npm run test:protection` in
`supabase/local-test` tries it.

<!-- That test reads the SQL below. -->
```sql
select cron.unschedule(jobid) from cron.job where jobname in ('expire-bookings', 'clean-scheduler-log');
drop function private.expire_bookings();
drop table private.booking_expiry_runs;

drop trigger limit_open_bookings on public.bookings;
drop function private.limit_open_bookings();
alter table public.bookings drop column request_id;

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
```

The extension `pg_cron` stays. Without jobs it does nothing.
