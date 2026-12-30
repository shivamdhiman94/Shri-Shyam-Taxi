-- Counts every row each person can read, in every table. The test data holds 7 people, 5 bookings
-- (3 of customer A, 2 of customer B), 4 offers, 11 history entries, 1 payment, 4 chats and 4 messages.
begin;
\ir fixtures.psql
select no_plan();

select is(
  tests.sees('unverified'),
  'vehicle_types 8',
  'someone who never verified their phone sees only the vehicle list'
);

select is(
  tests.sees('customer_blocked'),
  'profiles 1, vehicle_types 8',
  'a blocked person sees only their own profile'
);

select is(
  tests.sees('customer_a'),
  'booking_status_history 8, bookings 3, conversations 2, customers 1, messages 2, '
    'notifications 1, payments 1, profiles 1, push_tokens 1, vehicle_types 8',
  'customer A sees only their own records'
);

select is(
  tests.sees('customer_b'),
  'booking_status_history 3, bookings 2, conversations 2, customers 1, messages 2, '
    'notifications 1, profiles 1, push_tokens 1, vehicle_types 8',
  'customer B sees only their own records, and the offers only with the action for them'
);

select is(
  tests.sees('driver_new'),
  'customers 1, drivers 1, profiles 1, suppliers 1, vehicle_types 8, vehicles 1',
  'an applicant who is not approved yet sees only their own application'
);

select is(
  tests.sees('driver_one'),
  'booking_assignments 2, booking_offers 2, booking_status_history 7, bookings 2, conversations 1, customers 1, '
    'drivers 1, messages 1, notifications 1, profiles 1, suppliers 1, vehicle_types 8, vehicles 1',
  'driver one sees only their own trips, offers and car, and no payments'
);

select is(
  tests.sees('driver_two'),
  'booking_assignments 1, booking_offers 2, booking_status_history 2, bookings 1, conversations 1, customers 1, '
    'drivers 1, messages 1, profiles 1, suppliers 1, vehicle_types 8, vehicles 1',
  'driver two sees only their own trips, offers and car, and no payments'
);

select is(
  tests.sees('admin'),
  'customers 1, profiles 1, vehicle_types 8',
  'an admin who has not passed the second sign-in step sees nothing extra'
);

select is(
  tests.sees('admin', 'aal2'),
  'admin_activity 1, booking_assignments 3, booking_offers 4, booking_status_history 11, bookings 5, conversations 2, customers 7, '
    'drivers 3, messages 2, payments 1, profiles 7, suppliers 3, vehicle_types 8, vehicles 3',
  'an admin sees all business data, but not the chats, notifications or devices of others'
);

select is(
  tests.sees('customer_a', 'aal2'),
  tests.sees('customer_a'),
  'passing the second sign-in step does not turn a customer into an admin'
);

select * from finish();
rollback;
