-- Wrong or damaged data is refused, whoever sends it. These run as the database owner, who skips
-- the access rules.
begin;
\ir fixtures.psql
select no_plan();

-- Returns the name of the rule that refused a change.
create function tests.refused_by(p_table text, p_change text) returns text
language plpgsql as $$
declare
  v_rule text;
begin
  execute format('update public.%I set %s', p_table, p_change);
  return 'nothing';
exception when integrity_constraint_violation then
  get stacked diagnostics v_rule = constraint_name;
  return v_rule;
end;
$$;

insert into public.trip_locations (booking_id, driver_id, latitude, longitude, recorded_at)
values (tests.id('a_assigned'), tests.id('drv_one'), 27.18, 78.01, now());

insert into public.payments (id, booking_id, amount, method, upi_reference)
values (tests.id('pay_upi'), tests.id('b_assigned'), 100, 'upi', '412345678902');
insert into public.complaints (booking_id, reporter_id, against_id, reason)
values (tests.id('a_done'), tests.id('customer_a'), tests.id('driver_one'), 'late');

create temporary table wrong_data (rule text, table_name text, change text);
insert into wrong_data values
  ('profiles_phone_format', 'profiles', $$phone = '9876543210'$$),
  ('profiles_phone_format', 'profiles', $$phone = '+91 9876543210'$$),
  ('profiles_phone_format', 'profiles', $$phone = '+0919876543210'$$),
  ('profiles_full_name_length', 'profiles', $$full_name = '   '$$),
  ('profiles_full_name_length', 'profiles', $$full_name = repeat('x', 101)$$),
  ('customers_city_length', 'customers', $$city = '   '$$),
  ('customers_city_length', 'customers', $$city = repeat('x', 101)$$),
  ('suppliers_business_name_length', 'suppliers', $$business_name = ' x '$$),
  ('suppliers_business_name_length', 'suppliers', $$business_name = repeat('x', 121)$$),
  ('suppliers_city_length', 'suppliers', $$city = '   '$$),
  ('suppliers_city_length', 'suppliers', $$city = repeat('x', 101)$$),
  ('vehicle_types_id_format', 'vehicle_types', $$id = 'Mini Bus'$$),
  ('vehicle_types_name_length', 'vehicle_types', $$name = '   '$$),
  ('vehicle_types_name_length', 'vehicle_types', $$name = repeat('x', 51)$$),
  ('drivers_full_name_length', 'drivers', $$full_name = '   '$$),
  ('drivers_full_name_length', 'drivers', $$full_name = repeat('x', 101)$$),
  ('drivers_phone_format', 'drivers', $$phone = '9876543210'$$),
  ('drivers_active_has_phone', 'drivers', $$phone = null$$),
  ('drivers_license_format', 'drivers', $$license_number = 'UP80'$$),
  ('drivers_license_format', 'drivers', $$license_number = 'up80 20110012345'$$),
  ('drivers_license_format', 'drivers', $$license_number = repeat('X', 26)$$),
  ('vehicles_registration_format', 'vehicles', $$registration_number = 'UP 80 AB 1234'$$),
  ('vehicles_registration_format', 'vehicles', $$registration_number = 'up80ab1234'$$),
  ('vehicles_model_length', 'vehicles', $$model = '   '$$),
  ('vehicles_model_length', 'vehicles', $$model = repeat('x', 81)$$),
  ('bookings_pickup_address_length', 'bookings', $$pickup_address = '   '$$),
  ('bookings_pickup_address_length', 'bookings', $$pickup_address = repeat('x', 301)$$),
  ('bookings_drop_address_length', 'bookings', $$drop_address = '   '$$),
  ('bookings_drop_address_length', 'bookings', $$drop_address = repeat('x', 301)$$),
  ('bookings_notes_length', 'bookings', $$notes = repeat('x', 501)$$),
  ('bookings_status_note_length', 'bookings', $$status_note = repeat('x', 501)$$),
  ('bookings_return_only_for_round_trip', 'bookings', $$return_at = pickup_at + interval '1 day'$$),
  ('bookings_return_only_for_round_trip', 'bookings', $$trip_type = 'round_trip'$$),
  ('bookings_return_after_pickup', 'bookings', $$trip_type = 'round_trip', return_at = pickup_at$$),
  ('bookings_dates_are_real', 'bookings', $$trip_type = 'round_trip', return_at = 'infinity'$$),
  ('bookings_dates_are_real', 'bookings', $$pickup_at = 'infinity'$$),
  ('bookings_fare_range', 'bookings', $$fare_amount = 0$$),
  ('bookings_fare_range', 'bookings', $$fare_amount = -100$$),
  ('bookings_fare_range', 'bookings', $$fare_amount = 'NaN'$$),
  ('bookings_fare_range', 'bookings', $$fare_amount = 10000000$$),
  ('bookings_fare_set_when_confirmed', 'bookings', $$fare_amount = null$$),
  ('booking_assignments_ends_after_start', 'booking_assignments', $$ended_at = assigned_at - interval '1 second'$$),
  ('booking_assignments_supplier_id_fkey', 'booking_assignments',
    $$supplier_id = gen_random_uuid(), driver_id = null, vehicle_id = null, accepted_at = null, arriving_at = null, arrived_at = null$$),
  ('payments_amount_range', 'payments', $$amount = 0$$),
  ('payments_amount_range', 'payments', $$amount = -100$$),
  ('payments_amount_range', 'payments', $$amount = 'NaN'$$),
  ('payments_amount_range', 'payments', $$amount = 10000000$$),
  ('payments_note_length', 'payments', $$note = repeat('x', 501)$$),
  ('payments_upi_reference_format', 'payments', $$upi_reference = '12345'$$),
  ('payments_upi_reference_format', 'payments', $$upi_reference = '4123 4567 8901'$$),
  ('payments_upi_reference_only_for_upi', 'payments', $$upi_reference = '412345678901' where method = 'online'$$),
  ('payments_provider_reference_length', 'payments', $$provider_reference = 'x' where method = 'online'$$),
  ('payments_online_is_split', 'payments', $$driver_amount = null where method = 'online'$$),
  ('payments_split_adds_up', 'payments', $$driver_amount = driver_amount + 1 where method = 'online'$$),
  ('payments_split_adds_up', 'payments', $$platform_fee = -1, driver_amount = amount + 1 where method = 'online'$$),
  ('bookings_fee_range', 'bookings', $$platform_fee = -1$$),
  ('bookings_fee_range', 'bookings', $$platform_fee = fare_amount$$),
  ('suppliers_papers_folder', 'suppliers', $$licence_photo = 'other/licence.jpg'$$),
  ('suppliers_papers_folder', 'suppliers', $$car_photo = 'other/car.jpg'$$),
  ('suppliers_decision_note_length', 'suppliers', $$decision_note = repeat('x', 501)$$),
  ('booking_offers_price_range', 'booking_offers', $$price = 0$$),
  ('booking_offers_price_range', 'booking_offers', $$price = 99.5$$),
  ('booking_offers_price_range', 'booking_offers', $$price = 'NaN'$$),
  ('booking_offers_note_length', 'booking_offers', $$note = repeat('x', 201)$$),
  ('complaints_reason', 'complaints', $$reason = 'ugly'$$),
  ('complaints_details_length', 'complaints', $$details = repeat('x', 1001)$$),
  ('complaints_answer_length', 'complaints', $$answer = repeat('x', 501)$$),
  ('complaints_status', 'complaints', $$status = 'x'$$),
  ('complaints_outcome', 'complaints', $$status = 'closed', closed_at = now(), outcome = 'x'$$),
  ('complaints_closed', 'complaints', $$status = 'closed'$$),
  ('complaints_two_people', 'complaints', $$against_id = reporter_id$$),
  ('notifications_title_length', 'notifications', $$title = '   '$$),
  ('notifications_title_length', 'notifications', $$title = repeat('x', 121)$$),
  ('notifications_body_length', 'notifications', $$body = '   '$$),
  ('notifications_body_length', 'notifications', $$body = repeat('x', 501)$$),
  ('push_tokens_token_length', 'push_tokens', $$token = 'short'$$),
  ('push_tokens_token_length', 'push_tokens', $$token = repeat('x', 301)$$),
  ('conversations_sides', 'conversations', $$booking_id = null, support_user_id = null$$),
  ('conversations_sides', 'conversations',
    $$booking_id = tests.id('b_open'), support_user_id = tests.id('customer_a')$$),
  ('conversations_sides', 'conversations', $$kind = 'customer_supplier'$$),
  ('drivers_photo_folder', 'drivers', $$photo_path = 'other/photo.jpg'$$),
  ('booking_assignments_steps_in_order', 'booking_assignments', $$accepted_at = null, arriving_at = now(), arrived_at = null$$),
  ('booking_assignments_steps_in_order', 'booking_assignments', $$arriving_at = null, arrived_at = now()$$),
  ('booking_assignments_steps_need_driver', 'booking_assignments', $$driver_id = null, accepted_at = now()$$),
  ('trip_locations_latitude_range', 'trip_locations', $$latitude = 91$$),
  ('trip_locations_latitude_range', 'trip_locations', $$latitude = 'NaN'$$),
  ('trip_locations_longitude_range', 'trip_locations', $$longitude = -181$$),
  ('trip_locations_accuracy_range', 'trip_locations', $$accuracy_meters = -1$$),
  ('notifications_kind', 'notifications', $$kind = 'other'$$),
  ('messages_image_folder', 'messages', $$image_path = 'other/photo.jpg'$$),
  ('messages_body_length', 'messages', $$body = ''$$),
  ('messages_body_length', 'messages', $$body = '   '$$),
  ('messages_body_length', 'messages', $$body = repeat('x', 2001)$$);

select is(tests.refused_by(table_name, change), rule, format('%s refuses %s', table_name, change))
from wrong_data;

select is_empty(
  $$
    select conname from pg_constraint
    where connamespace = 'public'::regnamespace and contype = 'c'
    except
    select rule from wrong_data
  $$,
  'every data rule is tested above, including any added later'
);

-- Real-world values that must keep working ----------------------------------------------------------

select lives_ok(format('update public.%I set %s where id = tests.id(%L)', table_name, change, name), change)
from (values
  ('profiles', 'customer_a', $$full_name = 'श्याम सुंदर'$$),
  ('profiles', 'customer_a', $$phone = '+919876543210'$$),
  ('drivers', 'drv_new', $$license_number = 'UP80 20110012345'$$),
  ('drivers', 'drv_new', $$license_number = 'DL-0420110149646'$$),
  ('vehicles', 'car_one', $$registration_number = 'UP80AB1234'$$),
  ('vehicles', 'car_one', $$registration_number = 'DL1CAB1234'$$),
  ('vehicles', 'car_one', $$registration_number = '22BH1234AA'$$),
  ('payments', 'pay_upi', $$upi_reference = '412345678901'$$),
  ('bookings', 'a_pending', $$trip_type = 'round_trip', return_at = pickup_at + interval '1 hour'$$)
) as real_values (table_name, name, change);

-- Links and required details ------------------------------------------------------------------------

select is_empty(
  $$
    select a.attrelid::regclass, a.attname
    from pg_attribute a
    join pg_class c on c.oid = a.attrelid
    left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and a.attnum > 0
      and (a.atttypid = 'uuid'::regtype or a.attname like '%\_id')
      and pg_get_expr(d.adbin, d.adrelid) is distinct from 'gen_random_uuid()'
      and not exists (
        select 1 from pg_constraint f
        where f.conrelid = a.attrelid and f.contype = 'f' and f.convalidated and a.attnum = any (f.conkey)
      )
  $$,
  'everything that points to another record is a real link, so it cannot point to nothing'
);

select is_empty(
  $$
    select conrelid::regclass, conname from pg_constraint
    where contype = 'f' and confdeltype = 'c'
      and conrelid in (
        'public.bookings'::regclass, 'public.booking_assignments'::regclass,
        'public.booking_status_history'::regclass, 'public.payments'::regclass
      )
  $$,
  'deleting another record never deletes bookings, assignments, history or payments'
);

select bag_eq(
  $$
    select c.relname::text, string_agg(a.attname, ', ' order by a.attnum)
    from pg_attribute a join pg_class c on c.oid = a.attrelid
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and a.attnum > 0 and not a.attisdropped and not a.attnotnull
    group by 1
  $$,
  $$
    values
      ('profiles', 'phone, full_name'),
      ('customers', 'city'),
      ('drivers', 'profile_id, phone, license_number, license_expires_on, usual_vehicle_id, photo_path'),
      ('vehicles', 'model'),
      ('bookings', 'return_at, notes, fare_amount, status_note, platform_fee'),
      ('booking_assignments', 'driver_id, vehicle_id, assigned_by, ended_at, accepted_at, arriving_at, arrived_at'),
      ('booking_status_history', 'fare_amount, note, changed_by'),
      ('suppliers', 'licence_photo, car_photo, decision_note'), ('booking_offers', 'note'),
      ('complaints', 'details, outcome, answer, closed_at'),
      ('payments', 'upi_reference, note, recorded_by, provider_reference, platform_fee, driver_amount'),
      ('notifications', 'booking_id, read_at, conversation_id, event_key'),
      ('conversations', 'booking_id, support_user_id, supplier_id, driver_id'),
      ('messages', 'sender_id, image_path'),
      ('admin_activity', 'actor_id, previous, current'),
      ('trip_locations', 'accuracy_meters')
  $$,
  'only the listed details may be left empty'
);

select * from finish();
rollback;
