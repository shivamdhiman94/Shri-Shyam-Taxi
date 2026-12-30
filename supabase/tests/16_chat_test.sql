-- Who can open, read and write each chat, images, unread numbers and read marks.
begin;
\ir fixtures.psql
select no_plan();

-- Opens a chat as a person. Answers its name in this test, or the error.
create function tests.open(p_person text, p_kind public.chat_kind, p_booking text default null, p_with text default null)
returns text
language plpgsql as $$
declare
  v_id uuid;
begin
  perform tests.login(p_person, case when p_person = 'admin' then 'aal2' else 'aal1' end);
  v_id := public.open_chat(p_kind, tests.id(p_booking), tests.id(p_with));
  return (select kind from public.conversations where id = v_id);
exception when others then return sqlstate;
end;
$$;
create function tests.chat(p_kind public.chat_kind, p_booking text) returns uuid
language sql security definer as $$
  select id from public.conversations
  where kind = p_kind and booking_id is not distinct from tests.id(p_booking) order by created_at desc limit 1
$$;
create function tests.send(p_chat uuid, p_body text default 'Hello') returns text
language plpgsql as $$
begin
  insert into public.messages (conversation_id, body) values (p_chat, p_body);
  return 'sent';
exception when others then return sqlstate;
end;
$$;
create function tests.unread(p_person text, p_chat uuid) returns bigint
language plpgsql as $$
begin
  perform tests.login(p_person, case when p_person = 'admin' then 'aal2' else 'aal1' end);
  return (select unread from public.my_chats(conversation_id => p_chat));
end;
$$;
create function tests.add_image(p_name text) returns text
language plpgsql as $$
begin
  insert into storage.objects (bucket_id, name) values ('chat-images', p_name);
  return 'added';
exception when insufficient_privilege then return sqlstate;
end;
$$;
grant execute on all functions in schema tests to authenticated;

-- Opening ----------------------------------------------------------------------------------------------

select is(tests.open(person, kind::public.chat_kind, booking, with_person), answer, what)
from (values
  ('customer_a', 'customer_supplier', 'a_assigned', null, 'customer_supplier', 'a customer can write to their supplier'),
  ('supplier_one', 'customer_supplier', 'a_assigned', null, 'customer_supplier', 'and the supplier to them'),
  ('customer_a', 'customer_driver', 'a_assigned', null, 'customer_driver', 'a customer can write to their driver'),
  ('driver_one', 'customer_driver', 'a_assigned', null, 'customer_driver', 'and the driver to them'),
  ('supplier_one', 'supplier_driver', null, 'drv_one', 'supplier_driver', 'a supplier can write to their driver'),
  ('driver_one', 'supplier_driver', null, null, 'supplier_driver', 'and the driver to their supplier'),
  ('supplier_one', 'support', null, null, 'support', 'a supplier can write to support'),
  ('admin', 'support', null, 'driver_one', 'support', 'an admin can write to anyone from support'),
  ('customer_b', 'customer_supplier', 'a_assigned', null, 'PT404', 'another customer cannot join'),
  ('supplier_two', 'customer_supplier', 'a_assigned', null, 'PT404', 'nor another supplier'),
  ('driver_two', 'customer_driver', 'a_assigned', null, 'PT404', 'nor another driver'),
  ('driver_one', 'customer_supplier', 'a_assigned', null, 'PT404', 'a driver does not get the chat with the supplier'),
  ('supplier_one', 'customer_driver', 'a_assigned', null, 'PT404', 'nor the supplier that with the driver'),
  ('supplier_two', 'supplier_driver', null, 'drv_one', 'PT404', 'a supplier cannot write to another supplier''s driver'),
  ('customer_a', 'supplier_driver', null, 'drv_one', 'PT404', 'nor can a customer without a booking'),
  ('supplier_one', 'supplier_driver', null, 'drv_spare', 'PT404', 'a driver without a login has no chat'),
  ('customer_a', 'support', null, 'customer_b', 'PT404', 'nobody opens the support chat of someone else'),
  ('customer_b', 'customer_supplier', 'b_confirmed', null, 'PT404', 'there is no chat before a supplier is assigned'),
  ('customer_a', 'customer_supplier', 'a_done', null, 'PT404', 'and no new one after the trip'),
  ('customer_a', 'booking', 'a_assigned', null, 'PT404', 'the old group chat is not opened any more'),
  ('customer_blocked', 'support', null, null, 'PT404', 'a blocked person has no chat')
) as attempts (person, kind, booking, with_person, answer, what);
select tests.logout();
select is(
  (select count(*) from public.conversations where kind = 'customer_supplier'), 1::bigint,
  'both sides get the same chat'
);

-- Writing and reading ------------------------------------------------------------------------------------

select tests.login('customer_a');
select is(tests.send(tests.chat('customer_supplier', 'a_assigned')), 'sent', 'the customer writes to the supplier');
select tests.login('supplier_one');
select is(tests.send(tests.chat('customer_supplier', 'a_assigned'), 'Welcome'), 'sent', 'the supplier answers');
select tests.login('driver_one');
select is(tests.send(tests.chat('customer_supplier', 'a_assigned')), '42501', 'the driver cannot write there');
select is_empty(
  $$ select 1 from public.messages where conversation_id = tests.chat('customer_supplier', 'a_assigned') $$,
  'or read it'
);
select tests.login_admin();
select is_empty(
  $$ select 1 from public.messages where conversation_id = tests.chat('customer_supplier', 'a_assigned') $$,
  'admins read only support chats'
);
select is(tests.unread('customer_a', tests.chat('customer_supplier', 'a_assigned')), 1::bigint, 'one is new for the customer');
select is(tests.unread('supplier_one', tests.chat('customer_supplier', 'a_assigned')), 1::bigint, 'and one for the supplier');
select public.mark_chat_read(tests.chat('customer_supplier', 'a_assigned'));
select is(tests.unread('supplier_one', tests.chat('customer_supplier', 'a_assigned')), 0::bigint, 'none after reading');
select tests.login('customer_a');
select is(
  (select others_read_at is not null from public.my_chats(conversation_id => tests.chat('customer_supplier', 'a_assigned'))),
  true, 'the customer sees that it was read'
);
select results_eq(
  $$ select title, received, last_body, last_is_mine, is_open from public.my_chats()
     where kind = 'customer_supplier' $$,
  $$ values ('Supplier One Cabs', false, 'Welcome', false, true) $$, 'the list shows the other side and the last message'
);
select tests.login('supplier_one');
select results_eq(
  $$ select title, received from public.my_chats() where kind = 'customer_supplier' $$,
  $$ values ('Customer A', true) $$, 'also for the supplier'
);
select throws_ok(
  $$ select public.mark_chat_read(tests.chat('customer_driver', 'a_assigned')) $$, 'PT404', null,
  'nobody marks a chat of others as read'
);
select throws_ok(
  $$ insert into public.conversation_reads (conversation_id, profile_id)
     values (tests.chat('customer_supplier', 'a_assigned'), tests.id('customer_a')) $$,
  '42501', null, 'or in the name of someone else'
);

-- Retries, limits and time ----------------------------------------------------------------------------------

select tests.login('customer_a');
insert into public.messages (conversation_id, body, client_id)
values (tests.id('support_a'), 'Once', tests.id('one'));
select throws_ok(
  $$ insert into public.messages (conversation_id, body, client_id)
     values (tests.id('support_a'), 'Once', tests.id('one')) $$,
  '23505', null, 'a retry does not send a message twice'
);
select throws_ok(
  $$ insert into public.messages (conversation_id, body, created_at) values (tests.id('support_a'), 'Old', '2020-01-01') $$,
  '42501', null, 'the app cannot choose the time'
);
savepoint many;
select tests.send(tests.id('support_a')) from generate_series(1, 40);
select is(tests.send(tests.id('support_a')), 'PT429', 'after 30 messages a minute the person has to wait');
rollback to many;

-- Images -------------------------------------------------------------------------------------------------------

select is(
  tests.add_image(concat_ws('/', tests.id('support_a'), tests.id('customer_a'), 'one.jpg')), 'added',
  'an image can be added to an own chat'
);
select is(tests.add_image(name), '42501', what) from (values
  (concat_ws('/', tests.id('support_a'), tests.id('customer_b'), 'x.jpg'), 'not in the name of someone else'),
  (concat_ws('/', tests.id('support_b'), tests.id('customer_a'), 'x.jpg'), 'not to a chat of others'),
  ('x.jpg', 'and not anywhere else')
) as names (name, what);
select lives_ok(
  $$ insert into public.messages (conversation_id, body, image_path)
     values (tests.id('support_a'), '', concat_ws('/', tests.id('support_a'), tests.id('customer_a'), 'one.jpg')) $$,
  'an image needs no text'
);
select throws_ok(
  $$ insert into public.messages (conversation_id, body, image_path)
     values (tests.id('support_a'), '', concat_ws('/', tests.id('support_a'), tests.id('customer_a'), 'two.jpg')) $$,
  'PT400', null, 'an image that was not uploaded is refused'
);
select throws_ok(
  $$ insert into public.messages (conversation_id, body) values (tests.id('support_a'), '') $$,
  '23514', null, 'a message without text or image too'
);
select is((select count(*) from storage.objects), 1::bigint, 'the sender sees the image');
select tests.login('customer_b');
select is((select count(*) from storage.objects), 0::bigint, 'another person does not');
select tests.login('admin');
select is((select count(*) from storage.objects), 0::bigint, 'nor an admin without the second step');
select tests.login_admin();
-- Only this chat: an admin also sees every photo of a driver, and the test project keeps some from earlier tests.
select is(
  (select count(*) from storage.objects where bucket_id = 'chat-images' and split_part(name, '/', 1) = tests.id('support_a')::text),
  1::bigint, 'an admin sees images of support chats'
);

-- When the booking changes hands or ends -------------------------------------------------------------------------

select public.assign_booking(tests.id('a_assigned'), tests.id('supplier_two'), tests.id('drv_two'), tests.id('car_two'));
select tests.login('supplier_one');
select is_empty($$ select 1 from public.my_chats() where kind = 'customer_supplier' $$, 'the old supplier loses the chat');
select tests.login('customer_a');
select is(tests.send(tests.chat('customer_supplier', 'a_assigned')), '42501', 'the customer can no longer write to them');
select is(tests.open('supplier_two', 'customer_supplier', 'a_assigned'), 'customer_supplier', 'the new one gets a new chat');
select is(
  (select count(*) from public.messages m join public.conversations c on c.id = m.conversation_id
   where c.kind = 'customer_supplier'),
  0::bigint, 'without the old messages'
);
select public.cancel_booking(tests.id('a_assigned'), 'x') from (select tests.login('customer_a')) as x;
select tests.login('supplier_two');
select is(
  (select is_open from public.my_chats(conversation_id => (
    select id from public.conversations where kind = 'customer_supplier'
  ))),
  false, 'the chat closes with the booking'
);
select is(
  (select title from public.my_chats(conversation_id => (
    select id from public.conversations where kind = 'customer_supplier'
  ))),
  'Customer', 'and no longer shows the name of the customer'
);

-- Old group chats --------------------------------------------------------------------------------------------------

select tests.logout();
insert into public.conversations (id, kind, booking_id) values (tests.id('group'), 'booking', tests.id('a_assigned'));
insert into public.messages (conversation_id, sender_id, body) values (tests.id('group'), tests.id('customer_a'), 'Old');
select tests.login('customer_a');
select is_empty($$ select 1 from public.conversations where kind = 'booking' $$, 'an old group chat is closed to people');
select tests.login_admin();
select is(
  (select count(*) from public.messages where conversation_id = tests.id('group')), 1::bigint,
  'but its messages are kept, and an admin can read them'
);
select is(tests.send(tests.id('group')), '42501', 'without writing in it');

-- Live updates --------------------------------------------------------------------------------------------------------

select tests.logout();
select bag_eq(
  $$ select tablename::text from pg_publication_tables where pubname = 'supabase_realtime' $$,
  $$ values ('trip_locations'), ('messages'), ('conversation_reads'), ('notifications') $$,
  'only these tables send live updates, each with its rule for reading'
);
select bag_eq(
  $$ select id, public, file_size_limit from storage.buckets $$,
  $$ values ('driver-photos', false, 3145728::bigint), ('chat-images', false, 5242880::bigint) $$,
  'both folders for files are private and limited in size'
);

select * from finish();
rollback;
