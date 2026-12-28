-- Counts every row each person can read, in every table. The test data holds 9 people, 5 bookings
-- (3 of customer A, 2 of customer B), 14 history entries, 2 payments, 4 chats and 4 messages.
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
  'booking_status_history 9, bookings 3, conversations 2, customers 1, messages 2, '
    'notifications 1, payments 1, profiles 1, push_tokens 1, vehicle_types 8',
  'customer A sees only their own records'
);

select is(
  tests.sees('customer_b'),
  'booking_status_history 5, bookings 2, conversations 2, customers 1, messages 2, '
    'notifications 1, payments 1, profiles 1, push_tokens 1, vehicle_types 8',
  'customer B sees only their own records'
);

select is(
  tests.sees('supplier_one'),
  'booking_assignments 2, booking_status_history 8, bookings 2, conversations 1, customers 1, '
    'drivers 2, messages 1, notifications 1, profiles 1, suppliers 1, vehicle_types 8, vehicles 1',
  'supplier one sees only assigned bookings and their own fleet, and no payments'
);

select is(
  tests.sees('supplier_two'),
  'booking_assignments 1, booking_status_history 3, bookings 1, conversations 1, customers 1, '
    'drivers 1, messages 1, profiles 1, suppliers 1, vehicle_types 8, vehicles 1',
  'supplier two sees only assigned bookings and their own fleet, and no payments'
);

select is(
  tests.sees('supplier_new'),
  'customers 1, profiles 1, suppliers 1, vehicle_types 8',
  'an applicant who is not approved yet sees only their own application'
);

select is(
  tests.sees('driver_one'),
  'booking_assignments 2, booking_status_history 8, bookings 2, conversations 1, customers 1, '
    'drivers 1, messages 1, profiles 1, vehicle_types 8',
  'driver one sees only assigned bookings and their own driver record'
);

select is(
  tests.sees('driver_two'),
  'booking_assignments 1, booking_status_history 3, bookings 1, conversations 1, customers 1, '
    'drivers 1, messages 1, profiles 1, vehicle_types 8',
  'driver two sees only assigned bookings and their own driver record'
);

select is(
  tests.sees('admin'),
  'customers 1, profiles 1, vehicle_types 8',
  'an admin who has not passed the second sign-in step sees nothing extra'
);

select is(
  tests.sees('admin', 'aal2'),
  'booking_assignments 3, booking_status_history 14, bookings 5, conversations 4, customers 9, '
    'drivers 3, messages 4, payments 2, profiles 9, suppliers 3, vehicle_types 8, vehicles 2',
  'an admin sees all business data, but not other people''s notifications or devices'
);

select is(
  tests.sees('customer_a', 'aal2'),
  tests.sees('customer_a'),
  'passing the second sign-in step does not turn a customer into an admin'
);

select * from finish();
rollback;
