-- The marketplace: becoming a driver, offers, choosing one, giving a trip back, payment, complaints and blocking.
begin;
\ir fixtures.psql
select no_plan();

create function tests.offer_id(p_booking text, p_driver text) returns uuid
language sql stable security definer as $$
  select o.id from public.booking_offers o join public.drivers d on d.id = o.driver_id
  where o.booking_id = tests.id(p_booking) and d.supplier_id = tests.id(p_driver)
$$;
create function tests.offer_status(p_booking text, p_driver text) returns text
language sql stable security definer as $$
  select status::text from public.booking_offers where id = tests.offer_id(p_booking, p_driver)
$$;
create function tests.paper(p_person text, p_name text) returns text
language plpgsql security definer as $$
begin
  insert into storage.objects (bucket_id, name, owner_id)
  values ('driver-papers', tests.id(p_person) || '/' || p_name, tests.id(p_person)::text) on conflict do nothing;
  return tests.id(p_person) || '/' || p_name;
end;
$$;
create function tests.apply(
  p_person text, p_licence text default 'NEW 1', p_car text default 'up 80 zz 0001', p_until date default '2099-01-01',
  p_type text default 'ertiga', p_photo text default 'l.jpg'
) returns void
language plpgsql as $$
begin
  perform public.apply_as_driver('New Name', 'Agra', p_licence, p_until, p_type, p_car, 'Ertiga',
    tests.id(p_person) || '/' || p_photo, tests.id(p_person) || '/c.jpg');
end;
$$;
create function tests.complaint(p_against text) returns uuid
language sql stable security definer as $$ select id from public.complaints where against_id = tests.id(p_against) $$;
grant execute on all functions in schema tests to authenticated;
select tests.paper('customer_b', 'l.jpg'), tests.paper('customer_b', 'c.jpg');
select tests.paper('customer_a', 'l.jpg'), tests.paper('customer_a', 'c.jpg');
select tests.paper('driver_two', 'l.jpg'), tests.paper('driver_two', 'c.jpg');

-- Becoming a driver ------------------------------------------------------------------------------------------

select tests.login('customer_b');
select throws_ok($$ select tests.apply('customer_b', ' ') $$, 'PT400', 'Fill in all details', 'an empty licence number');
select throws_ok($$ select tests.apply('customer_b', p_until => '2020-01-01') $$, 'PT400', null, 'an expired licence');
select throws_ok($$ select tests.apply('customer_b', p_type => 'rocket') $$, 'PT400', null, 'a type of car we do not have');
select throws_ok($$ select tests.apply('customer_b', p_photo => 'none.jpg') $$, 'PT400', null, 'a photo that was not uploaded');
select throws_ok($$ select tests.apply('customer_a') $$, 'PT400', null, 'the papers of someone else');
select throws_ok($$ select tests.apply('customer_b', 'test 0000001') $$, 'PT409', null, 'the licence of another driver');
select throws_ok($$ select tests.apply('customer_b', p_car => 'ts-01 aa 0001') $$, 'PT409', null, 'the car of another driver');
select lives_ok($$ select tests.apply('customer_b') $$, 'a person can apply');
select is(public.my_role(), 'customer', 'but is no driver yet');
select is_empty('select 1 from public.open_bookings()', 'and sees no bookings of others');
select results_eq(
  $$ select s.status::text, d.license_number, v.registration_number from public.suppliers s
     join public.drivers d on d.supplier_id = s.id join public.vehicles v on v.supplier_id = s.id $$,
  $$ values ('pending', 'NEW 1', 'UP80ZZ0001') $$, 'the person sees the own application'
);
select throws_ok(
  $$ select public.decide_driver(tests.id('customer_b'), 'pending', 'approved') $$, '42501', null,
  'nobody approves themselves'
);
select throws_ok($$ select * from public.admin_drivers() $$, '42501', null, 'or lists the drivers');

select tests.login_admin();
select set_eq(
  $$ select name, trips from public.admin_drivers('pending') $$,
  $$ values ('Driver New', 0::bigint), ('New Name', 0) $$, 'an admin sees who waits'
);
select throws_ok(
  $$ select public.decide_driver(tests.id('customer_b'), 'pending', 'rejected', ' ') $$, 'PT400', null,
  'a refusal needs a reason'
);
select throws_ok(
  $$ select public.decide_driver(tests.id('customer_b'), 'pending', 'suspended', 'x') $$, 'PT400', null,
  'a decision that makes no sense'
);
select public.decide_driver(tests.id('customer_b'), 'pending', 'rejected', 'The photo is not clear');
select throws_ok(
  $$ select public.decide_driver(tests.id('customer_b'), 'pending', 'approved') $$, 'PT409', null,
  'a second admin cannot decide against the first'
);
select tests.login('customer_b');
select is((select decision_note from public.suppliers), 'The photo is not clear', 'the person reads why');
select tests.apply('customer_b');
select tests.login_admin();
select public.decide_driver(tests.id('customer_b'), 'pending', 'approved');
select tests.login('customer_b');
select is(public.my_role(), 'driver', 'after the approval the person is a driver');
select is_empty(
  $$ select 1 from public.open_bookings() where id = tests.id('b_open') $$, 'who does not see the own booking'
);
select throws_ok(
  $$ select public.make_offer(tests.id('b_open'), 1000) $$, 'PT404', null, 'and cannot offer a price for it'
);
select tests.apply('customer_b', p_car => 'UP80ZZ0002', p_type => 'sedan');
select is(public.my_role(), 'customer', 'another car has to be checked again');
select results_eq(
  $$ select registration_number, is_active from public.vehicles order by registration_number $$,
  $$ values ('UP80ZZ0001', false), ('UP80ZZ0002', true) $$, 'only the new car is in use'
);

select tests.login('driver_two');
select throws_ok(
  $$ select tests.apply('driver_two') $$, 'PT409', 'Finish your open trips first', 'not while a customer waits for the old car'
);

-- Papers in the storage
select is((select count(*) from storage.objects where bucket_id = 'driver-papers' and name !~ tests.id('driver_two')::text),
  0::bigint, 'nobody sees the papers of others');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name) values ('driver-papers', tests.id('driver_one') || '/x.jpg') $$,
  '42501', null, 'or adds one to them'
);
select lives_ok(
  $$ insert into storage.objects (bucket_id, name) values ('driver-papers', tests.id('driver_two') || '/x.jpg') $$,
  'an own one is fine'
);

-- Offers -----------------------------------------------------------------------------------------------------------

select results_eq(
  $$ select offers, my_price, my_offer::text from public.open_bookings(booking_id => tests.id('b_open')) $$,
  $$ values (1::bigint, 2500::numeric, 'open') $$, 'a driver sees the own offer'
);
select is((select count(*) from public.open_bookings()), 2::bigint, 'and every open booking for this type of car');
select is((select count(*) from public.open_bookings(mine => true)), 1::bigint, 'or only those with an own offer');
select is((select count(*) from public.open_bookings('A_PEND')), 1::bigint, 'the search finds places');
select is((select count(*) from public.open_bookings('%')), 0::bigint, 'and takes signs as they are');
select is(tests.rows($$ select 1 from public.bookings where status = 'pending' $$), 0::bigint,
  'the booking itself, with the customer, stays closed');
select throws_ok(format('select public.make_offer(tests.id(%L), %s)', 'a_pending', price), 'PT400', null, 'a price of ' || price)
from unnest(array['null', '0', '-5', '40', '99.5', '1000001', $$'NaN'$$, $$'infinity'$$]) as price;
select lives_ok($$ select public.make_offer(tests.id('a_pending'), 1500, ' AC car ') $$, 'a driver offers a price');
select lives_ok($$ select public.make_offer(tests.id('a_pending'), 1400) $$, 'and changes it');
select is((select count(*) from public.booking_offers where booking_id = tests.id('a_pending')), 1::bigint, 'it stays one offer');
select throws_ok($$ insert into public.booking_offers (booking_id, driver_id, vehicle_id, price)
  values (tests.id('a_pending'), tests.id('drv_two'), tests.id('car_two'), 1) $$, '42501', null, 'not past the rules');

select tests.login('driver_one');
select throws_ok(
  $$ select public.make_offer(tests.id('a_pending'), 1000) $$, 'PT409', 'You already have a trip at that time',
  'nobody can be in two places'
);
select is_empty('select 1 from public.booking_offers where price in (1400, 2500)', 'the prices of others are secret');
select throws_ok($$ select public.withdraw_offer(tests.id('a_pending')) $$, 'PT404', null, 'and their offers safe');
select tests.login('driver_new');
select throws_ok($$ select public.make_offer(tests.id('a_pending'), 1000) $$, 'PT404', null, 'an unchecked driver cannot offer');
select tests.login('customer_a');
select throws_ok($$ select public.make_offer(tests.id('b_open'), 1000) $$, 'PT404', null, 'nor a customer');
select results_eq(
  $$ select driver_name, price, trips from public.booking_offers(tests.id('a_pending')) $$,
  $$ values ('Driver Two', 1400::numeric, 0::bigint) $$, 'the customer sees the offers'
);
select results_eq(
  'select * from public.my_offer_counts()', $$ values (tests.id('a_pending'), 1::bigint) $$, 'and how many there are'
);
select is_empty($$ select * from public.booking_offers(tests.id('b_open')) $$, 'but not those of other customers');

-- Choosing ----------------------------------------------------------------------------------------------------------

select throws_ok(
  $$ select public.choose_offer(tests.offer_id('b_open', 'driver_two'), 2500) $$, 'PT404', null,
  'nobody chooses for another customer'
);
select throws_ok(
  $$ select public.choose_offer(tests.offer_id('a_pending', 'driver_two'), 1500) $$, 'PT409',
  'The driver changed the price. Please look at it again', 'an old price is not accepted'
);
savepoint before_choice;
select tests.login('driver_two');
select public.withdraw_offer(tests.id('a_pending'));
select tests.login('customer_a');
select throws_ok(
  $$ select public.choose_offer(tests.offer_id('a_pending', 'driver_two'), 1400) $$, 'PT409', null, 'nor an offer taken back'
);
rollback to before_choice;
select tests.logout();
update public.suppliers set status = 'suspended' where id = tests.id('driver_two');
select tests.login('customer_a');
select throws_ok(
  $$ select public.choose_offer(tests.offer_id('a_pending', 'driver_two'), 1400) $$, 'PT409', null, 'nor a suspended driver'
);
rollback to before_choice;
select tests.logout();
insert into public.booking_offers (id, booking_id, driver_id, vehicle_id, price)
values (tests.id('late_offer'), tests.id('a_pending'), tests.id('drv_one'), tests.id('car_one'), 900);
select tests.login('customer_a');
select is((select count(*) from public.booking_offers(tests.id('a_pending'))), 1::bigint,
  'a driver who got another trip at that time is not shown');
select throws_ok($$ select public.choose_offer(tests.id('late_offer'), 900) $$, 'PT409', null, 'and cannot be chosen');
select lives_ok($$ select public.choose_offer(tests.offer_id('a_pending', 'driver_two'), 1400) $$, 'the customer chooses');
select throws_ok(
  $$ select public.choose_offer(tests.id('late_offer'), 900) $$, 'PT404', null, 'only one driver'
);
select results_eq(
  $$ select status::text, fare_amount, platform_fee from public.bookings where id = tests.id('a_pending') $$,
  $$ values ('assigned', 1400::numeric, 40::numeric) $$, 'the price and the fee are fixed'
);
select results_eq(
  $$ select driver_name, driver_phone, vehicle_registration from public.trip_details(tests.id('a_pending')) $$,
  $$ values ('Driver Two', '+911000000022', 'TS01AA0002') $$, 'the customer gets the number of the driver'
);
select is(tests.offer_status('a_pending', 'driver_two'), 'chosen', 'one offer won');
select is(tests.offer_status('a_pending', 'driver_one'), 'lost', 'the other one did not');
select is(tests.offer_status('b_open', 'driver_two'), 'withdrawn', 'and an offer for the same time ends');
select tests.login('driver_two');
select results_eq(
  $$ select customer_name, customer_phone from public.trip_details(tests.id('a_pending')) $$,
  $$ values ('Customer A', '+911000000001') $$, 'the driver gets the number of the customer'
);
select throws_ok($$ select public.make_offer(tests.id('a_pending'), 9000) $$, 'PT404', null, 'the price cannot go up now');

-- Giving back ----------------------------------------------------------------------------------------------------------

select throws_ok($$ select public.give_back_trip(tests.id('a_pending'), ' ') $$, 'PT400', null, 'giving back needs a reason');
select tests.login('driver_one');
select throws_ok($$ select public.give_back_trip(tests.id('a_pending'), 'x') $$, 'PT404', null, 'and an own trip');
savepoint before_giving_back;
select tests.login('driver_two');
select lives_ok($$ select public.give_back_trip(tests.id('a_pending'), 'Car broke down') $$, 'a driver can give a trip back');
select is_empty($$ select 1 from public.trip_details(tests.id('a_pending')) $$, 'and loses the number of the customer');
select is_empty($$ select 1 from public.open_bookings(booking_id => tests.id('a_pending')) $$, 'and cannot offer again');
select tests.login('customer_a');
select results_eq(
  $$ select status::text, status_note, fare_amount, platform_fee from public.bookings where id = tests.id('a_pending') $$,
  $$ values ('pending', 'Car broke down', null::numeric, null::numeric) $$, 'the booking is open again'
);
select lives_ok($$ select public.report_problem(tests.id('a_pending'), 'late') $$, 'the customer can report that driver');
rollback to before_giving_back;

-- The end of the trip and the payment -------------------------------------------------------------------------------------

select tests.logout();
select tests.arrive('a_pending');
select tests.login('driver_two');
select throws_ok($$ select public.end_trip(tests.id('a_pending')) $$, 'PT404', null, 'a trip has to start first');
select public.start_trip(tests.id('a_pending'));
select throws_ok($$ select public.give_back_trip(tests.id('a_pending'), 'x') $$, 'PT404', null, 'then nobody gives it back');
select tests.login('driver_one');
select throws_ok($$ select public.end_trip(tests.id('a_pending')) $$, 'PT404', null, 'or ends the trip of another driver');
select tests.login('driver_two');
select public.end_trip(tests.id('a_pending'));
select tests.logout();
select is(tests.booking_status('a_pending'), 'payment_due', 'an ended trip waits for the payment');
select throws_ok(
  $$ update public.bookings set status = 'completed' where id = tests.id('a_pending') $$, 'P0001', 'The booking is not paid',
  'not even server code completes it unpaid'
);
select tests.login('driver_two');
select throws_ok($$ select public.pay_test(tests.id('a_pending')) $$, 'PT409', null, 'the driver cannot say it is paid');
select tests.login('customer_a');
select throws_ok(
  $$ select public.pay_test(tests.id('a_pending')) $$, 'PT409', 'Online payment is not set up yet',
  'without money only where the owner allowed it'
);
select throws_ok(
  $$ select public.record_online_payment(tests.id('a_pending'), 1400, 'pay_fake') $$, '42501', null,
  'the app cannot report a payment'
);
select throws_ok(
  $$ insert into public.bookings (trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at)
     values ('one_way', 'ertiga', 'From', 'To', now() + interval '20 days') $$,
  'PT409', 'Please pay for your last trip first', 'an unpaid trip stops the next booking'
);
select throws_ok($$ select public.cancel_booking(tests.id('a_pending'), 'x') $$, 'PT404', null, 'and cannot be cancelled');

savepoint before_payment;
select tests.login_server();
select throws_ok(
  $$ select public.record_online_payment(tests.id('a_pending'), 1399, 'pay_1') $$, 'PT409', null, 'a wrong amount'
);
select throws_ok(
  $$ select public.record_online_payment(tests.id('a_pending'), 1400, 'test-1') $$, 'PT400', null, 'a payment without money'
);
select lives_ok($$ select public.record_online_payment(tests.id('a_pending'), 1400, 'pay_1') $$, 'the payment arrives');
select lives_ok($$ select public.record_online_payment(tests.id('a_pending'), 1400, 'pay_1') $$, 'the same message again');
select throws_ok(
  $$ select public.record_online_payment(tests.id('a_pending'), 1400, 'pay_2') $$, 'PT409', null, 'but not a second payment'
);
select tests.logout();
select results_eq(
  $$ select amount, platform_fee, driver_amount from public.payments where booking_id = tests.id('a_pending') $$,
  $$ values (1400::numeric, 40::numeric, 1360::numeric) $$, '40 rupees stay with the platform, the rest is for the driver'
);
select is(tests.booking_status('a_pending'), 'completed', 'now the trip is completed');
rollback to before_payment;

select tests.logout();
update private.settings set test_payments = true, platform_fee = 60;
select tests.login('customer_b');
select throws_ok($$ select public.pay_test(tests.id('a_pending')) $$, 'PT404', null, 'nobody pays for others');
select tests.login('customer_a');
select is(public.app_rules(), '{"platform_fee": 60, "test_payments": true}'::jsonb, 'the app knows the rules');
select lives_ok($$ select public.pay_test(tests.id('a_pending')) $$, 'a test payment');
select throws_ok($$ select public.pay_test(tests.id('a_pending')) $$, 'PT404', null, 'only once');
select tests.login('driver_two');
select results_eq(
  'select fare, platform_fee, driver_amount from public.my_earnings(current_date - 1, current_date + 1)',
  $$ values (1400::numeric, 40::numeric, 1360::numeric) $$, 'a new fee does not change trips from before'
);
select is_empty(
  $$ select 1 from public.trip_details(tests.id('a_pending')) where customer_phone is not null $$,
  'after the payment the number is closed'
);
select tests.login('driver_one');
select is((select sum(driver_amount) from public.my_earnings(current_date - 1, current_date + 1)), 2960::numeric,
  'each driver sees only the own money');

-- Complaints ----------------------------------------------------------------------------------------------------------------

select tests.login('customer_a');
select throws_ok($$ select public.report_problem(tests.id('b_assigned'), 'late') $$, 'PT404', null, 'someone else''s trip');
select throws_ok($$ select public.report_problem(tests.id('a_pending'), 'ugly') $$, 'PT400', null, 'a reason we do not have');
select throws_ok($$ select public.report_problem(tests.id('a_pending'), 'other', ' ') $$, 'PT400', null, 'other needs words');
select lives_ok($$ select public.report_problem(tests.id('a_pending'), 'behaviour', 'Rude') $$, 'the customer reports the driver');
select throws_ok($$ select public.report_problem(tests.id('a_pending'), 'late') $$, 'PT409', null, 'once at a time');
select tests.login('driver_two');
select is(tests.rows('select 1 from public.complaints'), 0::bigint, 'the driver does not learn who complained');
select lives_ok($$ select public.report_problem(tests.id('b_assigned'), 'late') $$, 'a driver reports the customer');
select throws_ok($$ select * from public.admin_complaints() $$, '42501', null, 'the list is for admins');
select throws_ok(
  $$ select public.decide_complaint((select id from public.complaints), 'none') $$, '42501', null, 'and the decision too'
);

select tests.login_admin();
select set_eq(
  $$ select reporter_name, reporter_is_customer, against_name, against_complaints from public.admin_complaints(true) $$,
  $$ values ('Customer A', true, 'Driver Two', 1::bigint), ('Driver Two', false, 'New Name', 1) $$, 'an admin sees both sides'
);
select throws_ok($$ select public.decide_complaint(tests.complaint('driver_two'), 'shout') $$, 'PT400', null, 'a decision we do not have');
select public.decide_complaint(tests.complaint('customer_b'), 'warned', 'We talked to them');
select throws_ok(
  $$ select public.decide_complaint(tests.complaint('customer_b'), 'none') $$, 'PT409', null, 'a complaint is closed once'
);
select tests.login('customer_b');
select is((select count(*) from public.notifications where title = 'Warning'), 1::bigint, 'the person gets a warning');
select tests.login('driver_two');
select results_eq(
  'select outcome, answer from public.complaints', $$ values ('warned', 'We talked to them') $$, 'the reporter reads the answer'
);
savepoint before_block;
select tests.login_admin();
select public.decide_complaint(tests.complaint('driver_two'), 'blocked');
select tests.login('driver_two');
select is(public.my_role(), null, 'a blocked driver has no access');
select is_empty('select 1 from public.open_bookings()', 'and sees no bookings');
select tests.login('customer_b');
select results_eq(
  $$ select status::text, status_note from public.bookings where id = tests.id('b_assigned') $$,
  $$ values ('pending', 'The driver is no longer available') $$, 'the next customer can choose someone else'
);
rollback to before_block;

select tests.login_admin();
select public.decide_driver(tests.id('driver_two'), 'approved', 'suspended', 'Papers are missing');
select tests.logout();
select is(tests.booking_status('b_assigned'), 'pending', 'a suspended driver loses the open trips');
select tests.login('driver_two');
select is(public.my_role(), 'customer', 'and is no driver');
select throws_ok($$ select tests.apply('driver_two') $$, 'PT409', null, 'and cannot get around it with a new application');
rollback to before_block;

select tests.login_admin();
select tests.rows($$ update public.profiles set status = 'blocked' where id = tests.id('customer_b') $$);
select tests.logout();
select is(tests.booking_status(b), 'cancelled', 'a blocked customer keeps no booking: ' || b)
from unnest(array['b_open', 'b_assigned']) as b;

select * from finish();
rollback;
