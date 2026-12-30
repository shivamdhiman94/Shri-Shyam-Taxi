-- Deleting one's own account: who may, what goes, what stays.
begin;
\ir fixtures.psql
select no_plan();

-- Every table where a text still stands, such as a number or a name.
create function tests.traces(p_text text) returns text
language plpgsql as $$
declare
  v_table regclass;
  v_found boolean;
  v_list text[] := '{}';
begin
  for v_table in
    select oid::regclass from pg_class
    where relnamespace in ('public'::regnamespace, 'private'::regnamespace, 'auth'::regnamespace)
      and relkind = 'r' and relname not in ('audit_log_entries', 'files_to_delete')
    order by 1
  loop
    execute format('select exists (select 1 from %s t where strpos(to_jsonb(t)::text, $1) > 0)', v_table)
      into v_found using p_text;
    if v_found then
      v_list := v_list || v_table::text;
    end if;
  end loop;
  return array_to_string(v_list, ', ');
end;
$$;

-- More about these people than the shared fixtures have.
update public.profiles set full_name = 'Person Supplier' where id = tests.id('supplier_one');
update public.customers set city = 'Trace City' where id = tests.id('customer_a');
update public.bookings set notes = 'Trace note' where id = tests.id('a_done');
update public.drivers set photo_path = concat_ws('/', supplier_id, id, 'p.jpg'), license_expires_on = '2030-01-01'
where id = tests.id('drv_one');
insert into public.payments (booking_id, amount, method, note) values (tests.id('a_done'), 3000, 'cash', 'Trace payment');
insert into public.notification_settings (profile_id) values (tests.id('customer_a'));
insert into public.conversations (id, kind, booking_id, supplier_id, driver_id) values
  (tests.id('chat_crew'), 'supplier_driver', null, tests.id('supplier_one'), tests.id('drv_one')),
  (tests.id('chat_old'), 'booking', tests.id('b_confirmed'), null, null);
insert into public.messages (conversation_id, sender_id, body) values
  (tests.id('chat_a'), tests.id('driver_one'), 'Answer to customer A'),
  (tests.id('chat_crew'), tests.id('driver_one'), 'Trace to supplier'),
  (tests.id('chat_old'), tests.id('driver_one'), 'Trace in old group'),
  (tests.id('chat_old'), tests.id('customer_b'), 'B in old group');
insert into storage.objects (bucket_id, name) values
  ('chat-images', concat_ws('/', tests.id('chat_a'), tests.id('customer_a'), 'a.jpg')),
  ('chat-images', concat_ws('/', tests.id('chat_b'), tests.id('customer_b'), 'b.jpg')),
  ('driver-photos', concat_ws('/', tests.id('supplier_one'), tests.id('drv_one'), 'p.jpg')),
  ('driver-photos', concat_ws('/', tests.id('supplier_two'), tests.id('drv_two'), 'p.jpg'));
insert into auth.sessions (id, user_id)
  select tests.id('session ' || name), tests.id(name) from unnest(array['customer_a', 'customer_b']) as name;
insert into auth.identities (user_id, provider, provider_id, identity_data)
  select tests.id(name), 'phone', tests.id(name)::text, '{"phone": "of the person"}'
  from unnest(array['customer_a', 'customer_b']) as name;
update auth.users set raw_user_meta_data = '{"phone": "911000000001"}' where id = tests.id('customer_a');

-- Who may not -----------------------------------------------------------------------------------------------------

select tests.login('customer_blocked');
select throws_ok('select public.delete_my_account()', '42501', null, 'a blocked person cannot get rid of the block');
select tests.login('admin');
select throws_ok('select public.delete_my_account()', 'PT409', null, 'an admin cannot, before the second step');
select tests.login_admin();
select throws_ok('select public.delete_my_account()', 'PT409', null, 'or after it');
select tests.login('unverified');
select throws_ok('select public.delete_my_account()', '42501', null, 'or someone without a verified number');
select tests.login_server();
select throws_ok('select public.delete_my_account()', '42501', null, 'server code has no account to delete');

select tests.login(person) from (values ('customer_a')) as x (person);
select throws_like('select public.delete_my_account()', '%open booking%', 'a customer first ends the open bookings');
select tests.login('driver_one');
select throws_like('select public.delete_my_account()', '%open trip%', 'a driver first ends the open trips');
select tests.login('supplier_one');
select throws_like('select public.delete_my_account()', '%open trip%', 'and a supplier too');
select tests.logout();
select is((select count(*) from private.files_to_delete), 0::bigint, 'a refused try changes nothing');
select is((select phone from public.profiles where id = tests.id('customer_a')), '+911000000001', 'not even the number');

-- A customer --------------------------------------------------------------------------------------------------------

select tests.login('customer_a');
select public.cancel_booking(tests.id('a_pending'), 'Trace reason one');
select throws_like('select public.delete_my_account()', '%open booking%', 'one open booking is enough to wait');
select public.cancel_booking(tests.id('a_assigned'), 'Trace reason two');
select lives_ok('select public.delete_my_account()', 'without open bookings, the account is deleted');
select tests.logout();

select is(tests.traces('1000000001'), '', 'the number is nowhere any more');
select is(tests.traces('Customer A'), '', 'nor the name');
select is(tests.traces('customer A'), '', 'nor what they wrote, or what was written to them');
select is(tests.traces('Trace City'), '', 'nor the city');
select is(tests.traces('Trace note') || tests.traces('Trace reason') || tests.traces('Trace payment'), '',
  'nor the notes and reasons');
select is(tests.traces('a_done pickup') || tests.traces('a_assigned drop'), '', 'nor the addresses');
select results_eq(
  $$ select status::text, fare_amount from public.bookings where customer_id = tests.id('customer_a') order by booking_number $$,
  $$ values ('cancelled', null::numeric), ('cancelled', 4000), ('completed', 3000) $$,
  'the bookings stay with their status and fare'
);
select is(
  (select sum(amount) from public.payments p join public.bookings b on b.id = p.booking_id
   where b.customer_id = tests.id('customer_a')), 4000::numeric, 'and the payments'
);
select is(
  (select count(*) from public.notifications where recipient_id = tests.id('customer_a'))
  + (select count(*) from public.push_tokens where profile_id = tests.id('customer_a'))
  + (select count(*) from public.notification_settings where profile_id = tests.id('customer_a'))
  + (select count(*) from auth.sessions where user_id = tests.id('customer_a'))
  + (select count(*) from auth.identities where user_id = tests.id('customer_a')),
  0::bigint, 'notifications, phones, settings and logins are gone'
);
select results_eq(
  $$ select bucket_id, name from private.files_to_delete $$,
  $$ values ('chat-images', concat_ws('/', tests.id('chat_a'), tests.id('customer_a'), 'a.jpg')) $$,
  'only their own image waits for its deletion'
);

select tests.login('customer_a');
select throws_ok('select public.delete_my_account()', '42501', null, 'a login that is still open can do nothing');
select is(public.my_role(), null, 'and has no role');
select throws_ok(
  $$ insert into public.bookings (trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at)
     values ('one_way', 'suv', 'Agra', 'Delhi', now() + interval '1 day') $$, '42501', null, 'it cannot book'
);
select tests.logout();
select is(tests.sees('customer_a'), 'profiles 1, vehicle_types 8', 'and sees only its own empty row');

-- Other people keep everything.
select is(
  (select count(*) from public.messages where sender_id = tests.id('customer_b'))
  + (select count(*) from public.push_tokens where profile_id = tests.id('customer_b'))
  + (select count(*) from auth.sessions where user_id = tests.id('customer_b'))
  + (select count(*) from auth.identities where user_id = tests.id('customer_b')),
  6::bigint, 'another customer keeps chats, phone and login'
);
select is((select phone from public.profiles where id = tests.id('customer_b')), '+911000000002', 'and number');
select is(
  (select pickup_address from public.bookings where id = tests.id('b_assigned')), 'b_assigned pickup', 'and addresses'
);

-- The same number again.
insert into auth.users (id, phone, phone_confirmed_at) values (tests.id('customer_a_again'), '911000000001', now());
select is((select phone from public.profiles where id = tests.id('customer_a_again')), '+911000000001',
  'the same number can make a new account');
select is(tests.sees('customer_a_again'), 'customers 1, profiles 1, vehicle_types 8', 'which starts empty');

select tests.login_admin();
select is(
  (public.admin_dashboard() ->> 'customers')::integer,
  (select count(*)::integer from public.profiles p where p.phone is not null
     and p.id not in (tests.id('admin'), tests.id('supplier_one'), tests.id('supplier_two'), tests.id('driver_one'), tests.id('driver_two'))),
  'the dashboard does not count deleted accounts'
);
select is((select count(*) from public.admin_bookings()), 5::bigint, 'the admin still finds every booking');
select tests.logout();

-- The owner does it for someone who calls. docs/ACCOUNT-DELETION.md has the same two lines.
select set_config('request.jwt.claims', json_build_object('sub', id)::text, true)
from public.profiles where phone = '+911000000001';
select lives_ok('select private.delete_my_account()', 'the owner can delete an account in the SQL editor');
select tests.logout();
select is(tests.traces('1000000001'), '', 'and that number is gone again');

-- A driver ----------------------------------------------------------------------------------------------------------

select tests.login('driver_one');
select lives_ok('select public.delete_my_account()', 'a driver without an open trip can delete the account');
select tests.logout();
select is(tests.traces('1000000021') || tests.traces('Driver One') || tests.traces('TEST 0000001'), '',
  'number, name and licence are nowhere any more');
select is(tests.traces('Trace to supplier') || tests.traces('Trace in old group'), '', 'nor what they wrote');
select is(tests.traces('B in old group'), 'messages', 'what others wrote in a group stays');
select results_eq(
  $$ select full_name, is_active, photo_path, profile_id, license_expires_on from public.drivers where id = tests.id('drv_one') $$,
  $$ values ('Deleted driver', false, null::text, null::uuid, null::date) $$,
  'the supplier keeps an empty record, so that old trips still add up'
);
select is((select count(*) from private.files_to_delete where bucket_id = 'driver-photos'), 1::bigint, 'the photo waits too');
select tests.login('supplier_one');
select throws_ok(
  $$ update public.drivers set is_active = true where id = tests.id('drv_one') $$, '23514', null,
  'the supplier cannot bring the driver back'
);
select is((select count(*) from public.drivers where is_active), 1::bigint, 'and keeps the other driver');

-- A supplier --------------------------------------------------------------------------------------------------------

select lives_ok('select public.delete_my_account()', 'a supplier without an open trip can delete the account');
select tests.logout();
select is(
  tests.traces('1000000011') || tests.traces('Supplier One Cabs') || tests.traces('Person Supplier')
  || tests.traces('1000000023') || tests.traces('Driver Spare'), '',
  'number, business and the drivers they entered are nowhere any more'
);
select is(
  (select count(*) from public.drivers where supplier_id = tests.id('supplier_one') and is_active)
  + (select count(*) from public.vehicles where supplier_id = tests.id('supplier_one') and is_active),
  0::bigint, 'nothing of theirs is active'
);
select is((select status::text from public.suppliers where id = tests.id('supplier_one')), 'suspended', 'nor approved');
select is((select count(*) from public.booking_assignments where supplier_id = tests.id('supplier_one')), 2::bigint,
  'their finished trips stay in the records');
select is((select count(*) from public.notifications where recipient_id = tests.id('supplier_one')), 0::bigint,
  'and no new notification is left');
select tests.login('supplier_new');
select lives_ok('select public.delete_my_account()', 'an applicant can delete the account too');
select tests.logout();
select is(tests.traces('New Applicant Cabs'), '', 'and the application goes with it');

-- Files ---------------------------------------------------------------------------------------------------------------

select tests.login('customer_b');
select throws_ok('select * from public.files_to_delete()', '42501', null, 'people cannot read the list of files');
select tests.login_server();
select is((select count(*) from public.files_to_delete()), 2::bigint, 'the server function gets it');
select is((select count(*) from public.files_to_delete()), 2::bigint, 'and gets it again while the files are there');
select is((select count(*) from public.files_to_delete(1)), 1::bigint, 'in parts, if it wants');
select tests.logout();
-- Supabase refuses to delete these rows by hand unless this is set.
select set_config('storage.allow_delete_query', 'true', true);
delete from storage.objects where bucket_id = 'chat-images' and split_part(name, '/', 2) = tests.id('customer_a')::text;
select tests.login_server();
select is((select string_agg(bucket_id, ',') from public.files_to_delete()), 'driver-photos', 'a deleted file leaves the list');
select tests.logout();

select * from finish();
rollback;
