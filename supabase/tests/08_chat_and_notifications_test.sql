-- Chats, notifications and phones registered for notifications.
begin;
\ir fixtures.psql
select no_plan();

-- Customers ------------------------------------------------------------------------------------------

select tests.login('customer_a');
select bag_eq(
  $$ select body from public.messages $$,
  $$ values ('Message from customer A'), ('Support question from A') $$,
  'customer A reads only messages in their own chats'
);
select results_eq(
  $$ insert into public.messages (conversation_id, body) values (tests.id('chat_a'), 'Hello') returning sender_id $$,
  $$ values (tests.id('customer_a')) $$,
  'a message is signed with the sender''s own account'
);
select throws_ok(
  $$ insert into public.messages (conversation_id, sender_id, body)
     values (tests.id('chat_a'), tests.id('driver_one'), 'Pretending') $$,
  '42501', null, 'nobody can send a message as someone else'
);
select throws_ok(
  $$ insert into public.messages (conversation_id, body) values (tests.id('chat_b'), 'Hello') $$,
  '42501', null, 'nobody can write in someone else''s booking chat'
);
select throws_ok(
  $$ insert into public.messages (conversation_id, body) values (tests.id('support_b'), 'Hello') $$,
  '42501', null, 'nobody can write in someone else''s support chat'
);
select throws_ok(
  $$ update public.messages set body = 'Changed' where id = tests.id('msg_a') $$,
  '42501', null, 'a sent message cannot be edited'
);
select throws_ok(
  $$ delete from public.messages where id = tests.id('msg_a') $$,
  '42501', null, 'a sent message cannot be deleted'
);
select throws_ok(
  $$ insert into public.messages (conversation_id, body) values (tests.id('chat_a'), '   ') $$,
  '23514', null, 'a blank message is refused'
);

select is(
  tests.rows($$ insert into public.conversations (booking_id) values (tests.id('a_pending')) $$),
  1::bigint, 'a customer can open the chat of their own booking'
);
select throws_ok(
  $$ insert into public.conversations (booking_id) values (tests.id('b_confirmed')) $$,
  '42501', null, 'but not of someone else''s booking'
);
select throws_ok(
  $$ insert into public.conversations (support_user_id) values (tests.id('supplier_one')) $$,
  '42501', null, 'nor a support chat in someone else''s name'
);
select throws_ok(
  $$ insert into public.conversations (booking_id, support_user_id) values (tests.id('a_done'), tests.id('customer_a')) $$,
  '23514', null, 'a chat is about a booking or about support, never both'
);

select is(
  tests.rows($$ insert into public.conversations (booking_id) values (tests.id('a_done')) $$),
  1::bigint, 'a finished booking still has its chat page'
);
select throws_ok(
  $$ insert into public.messages (conversation_id, body)
     select id, 'Hello' from public.conversations where booking_id = tests.id('a_done') $$,
  '42501', null, 'but no more messages can be sent after the trip'
);

-- Suppliers, drivers and admins ---------------------------------------------------------------------

select tests.login('driver_one');
select is_empty(
  $$ select 1 from public.messages where conversation_id in (tests.id('support_a'), tests.id('chat_b')) $$,
  'a driver cannot read support chats or other bookings'' chats'
);
select is(
  tests.rows($$ insert into public.messages (conversation_id, body) values (tests.id('chat_a'), 'On my way') $$),
  1::bigint, 'the assigned driver can write to the customer'
);
select throws_ok(
  $$ insert into public.messages (conversation_id, body)
     select id, 'Hello' from public.conversations where booking_id = tests.id('a_done') $$,
  '42501', null, 'a driver cannot keep messaging a customer after the trip'
);

select tests.login_admin();
select public.assign_booking(tests.id('a_assigned'), tests.id('supplier_two'), tests.id('drv_two'), tests.id('car_two'));
select tests.login('driver_one');
select is_empty(
  $$ select 1 from public.messages where conversation_id = tests.id('chat_a') $$,
  'when the booking moves to someone else, the old driver can no longer read the chat'
);
select throws_ok(
  $$ insert into public.messages (conversation_id, body) values (tests.id('chat_a'), 'Hello') $$,
  '42501', null, 'nor write in it'
);
select tests.login('driver_two');
select isnt_empty(
  $$ select 1 from public.messages where conversation_id = tests.id('chat_a') $$,
  'the new driver can read it'
);

select tests.login_admin();
select results_eq(
  $$ insert into public.messages (conversation_id, body) values (tests.id('support_a'), 'How can we help?') returning sender_id $$,
  $$ values (tests.id('admin')) $$,
  'an admin can answer a support chat'
);
select throws_ok(
  $$ insert into public.messages (conversation_id, sender_id, body)
     values (tests.id('support_a'), tests.id('customer_a'), 'Pretending') $$,
  '42501', null, 'but cannot write as the customer'
);

-- Notifications ----------------------------------------------------------------------------------------

select tests.login('customer_a');
select results_eq(
  $$ select title from public.notifications $$, $$ values ('For A') $$,
  'a person reads only their own notifications'
);
select is(
  tests.rows($$ update public.notifications set read_at = now() $$),
  1::bigint, 'and can mark only their own as read'
);
select throws_ok(
  $$ update public.notifications set title = 'Changed' $$,
  '42501', null, 'a notification''s text cannot be changed'
);
select throws_ok(
  $$ insert into public.notifications (recipient_id, title, body) values (tests.id('customer_b'), 'Fake', 'Body') $$,
  '42501', null, 'nobody can send a fake notification'
);
select tests.login_server();
select is(
  tests.rows($$ insert into public.notifications (recipient_id, title, body) values (tests.id('customer_a'), 'Real', 'Body') $$),
  1::bigint, 'server code can send one'
);

-- Phones registered for notifications --------------------------------------------------------------------

select tests.login('customer_a');
select throws_ok(
  $$ insert into public.push_tokens (token, profile_id, platform) values ('test-token-stolen', tests.id('customer_b'), 'ios') $$,
  '42501', null, 'nobody can register a phone in someone else''s name'
);
select is(
  tests.rows($$ delete from public.push_tokens where token = 'test-token-customer-b' $$),
  0::bigint, 'nobody can remove someone else''s phone'
);

-- Customer B signs in on customer A's phone.
select tests.login('customer_b');
select public.register_push_token('test-token-customer-a', 'android');
select is(tests.rows($$ select 1 from public.push_tokens $$), 2::bigint, 'the phone now belongs to customer B');
select tests.login('customer_a');
select is(tests.rows($$ select 1 from public.push_tokens $$), 0::bigint, 'and no longer receives customer A''s notifications');
select tests.login('customer_b');
select is(
  tests.rows($$ delete from public.push_tokens where token = 'test-token-customer-a' $$),
  1::bigint, 'a person can remove their own phone when signing out'
);

select * from finish();
rollback;
