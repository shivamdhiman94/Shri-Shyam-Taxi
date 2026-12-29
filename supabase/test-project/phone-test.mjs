// Helps with a test on a phone: plays the admin and the driver, so that one phone is enough, and is the authenticator
// app of the test admin. Works only on the test project.
// docs/PHONE-TEST.md says when to use it.
// Usage: npm run phone                    lists the bookings
//        npm run phone confirm 1000123    then "assign", "start" and "complete" with the same booking ID
//        npm run phone code               shows the 6-digit code for the admin panel of the test admin
//        npm run phone fill               adds 25 cancelled bookings for the test customer, for a long list
import { authenticatorCode } from '../local-test/login/checks.mjs';
import { openProject, PHONES } from './project.mjs';

const [action = 'list', number] = process.argv.slice(2);
const steps = {
  confirm: `update public.bookings set status = 'confirmed', fare_amount = 4000 where id = v_id;`,
  assign: `
    insert into public.booking_assignments (booking_id, supplier_id, driver_id, vehicle_id)
    select v_id, d.supplier_id, d.id, v.id
    from public.drivers d join public.vehicles v using (supplier_id) limit 1;
    update public.bookings set status = 'assigned' where id = v_id;`,
  start: `update public.bookings set status = 'on_trip' where id = v_id;`,
  complete: `update public.bookings set status = 'completed' where id = v_id;`,
};
if (!['list', 'fill', 'code'].includes(action) && !(steps[action] && /^\d{7,10}$/.test(number ?? ''))) {
  console.log('Use: npm run phone [list|fill|code], or npm run phone confirm|assign|start|complete <booking ID>');
  process.exit(1);
}

const { sql } = await openProject();
if (action === 'code') {
  const [app] = await sql(`
    select f.secret from auth.mfa_factors f join private.admins a on a.authenticator_id = f.id
    join public.profiles p on p.id = a.profile_id where p.phone = '+${PHONES.ADMIN}'
  `);
  if (app) {
    const left = 30 - (Math.floor(Date.now() / 1000) % 30);
    console.log(`Code for the admin panel: ${authenticatorCode(app.secret)} (a new one in ${left} seconds)`);
  } else console.log('The test admin has no authenticator app yet. Run "npm run test:roles" first.');
  process.exit();
}
try {
  if (action === 'fill') {
    await sql(`
      with new as (
        insert into public.bookings
          (customer_id, trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at)
        select p.id, 'one_way', 'suv', 'Long list', 'Place ' || n, now() + make_interval(days => n)
        from public.profiles p, generate_series(1, 25) n where p.phone = '+${PHONES.CUSTOMER}' returning id
      ) select count(*) from new;
      update public.bookings set status = 'cancelled', status_note = 'Made for the phone test'
      where pickup_address = 'Long list' and status = 'pending';
    `);
  } else if (action !== 'list') {
    await sql(`
      do $$
      declare v_id uuid := (select id from public.bookings where booking_number = ${number});
      begin
        if v_id is null then raise 'There is no booking ${number}'; end if;
        ${steps[action]}
      end;
      $$;
    `);
  }
  const rows = await sql(`
    select b.booking_number as "ID", right(p.phone, 10) as customer, b.status, b.vehicle_type_id as vehicle,
      left(b.pickup_address, 20) as pickup, left(b.drop_address, 20) as "drop"
    from public.bookings b join public.profiles p on p.id = b.customer_id
    order by b.booking_number desc limit 15
  `);
  console.table(rows);
} catch (error) {
  console.log(`Not done: ${/ERROR:[^\\]*/.exec(error.message)?.[0] ?? error.message}`);
  process.exitCode = 1;
}
