-- Nothing is reachable unless a migration opened it by name.
begin;
\ir fixtures.psql
select no_plan();

-- Signed-out visitors -------------------------------------------------------------------------

select is_empty(
  $$
    select c.relname, a.privilege_type
    from pg_class c cross join lateral aclexplode(c.relacl) a
    where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace)
      and a.grantee in (0, 'anon'::regrole)
    union all
    select c.relname || '.' || att.attname, a.privilege_type
    from pg_attribute att
    join pg_class c on c.oid = att.attrelid
    cross join lateral aclexplode(att.attacl) a
    where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace)
      and a.grantee in (0, 'anon'::regrole)
  $$,
  'signed-out visitors have no rights on any table, view, sequence or column'
);

select is_empty(
  $$
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and has_function_privilege('anon', p.oid, 'execute')
  $$,
  'signed-out visitors cannot run any function'
);

create function tests.visitor_reaches(p_table name) returns text
language plpgsql as $$
declare
  v_column name := (
    select attname from pg_attribute
    where attrelid = format('public.%I', p_table)::regclass and attnum > 0 and attidentity = ''
    order by attnum
    limit 1
  );
  v_sql text;
  v_reached text := '';
begin
  perform tests.login_signed_out_visitor();
  foreach v_sql in array array[
    format('select * from public.%I', p_table),
    format('insert into public.%I default values', p_table),
    format('update public.%I set %I = %I', p_table, v_column, v_column),
    format('delete from public.%I', p_table),
    format('truncate public.%I', p_table)
  ] loop
    begin
      execute v_sql;
      v_reached := v_reached || v_sql || '; ';
    exception when insufficient_privilege then
      null;
    end;
  end loop;
  perform tests.logout();
  return v_reached;
end;
$$;

select is(tests.visitor_reaches(relname), '', format('a signed-out visitor cannot read or change %s', relname))
from pg_class
where relnamespace = 'public'::regnamespace and relkind = 'r'
order by relname;

-- Every table ---------------------------------------------------------------------------------

select is_empty(
  $$
    select oid::regclass from pg_class
    where relnamespace in ('public'::regnamespace, 'private'::regnamespace)
      and relkind in ('r', 'p') and not relrowsecurity
  $$,
  'row level security is on for every table, including the private ones'
);

select is_empty(
  $$
    select relname from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and not exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polcmd = 'r')
  $$,
  'every table has a rule for reading'
);

select is_empty(
  $$ select tablename, policyname from pg_policies where schemaname = 'public' and roles <> '{authenticated}' $$,
  'every rule applies to signed-in people only'
);

select is_empty(
  $$
    select tablename, policyname from pg_policies
    where schemaname = 'public' and (qual = 'true' or with_check = 'true' or permissive <> 'PERMISSIVE')
  $$,
  'no rule lets everyone through'
);

select is_empty(
  $$
    select c.conrelid::regclass, c.conname from pg_constraint c
    where c.contype = 'f'
      and c.connamespace in ('public'::regnamespace, 'private'::regnamespace)
      and not exists (
        select 1 from pg_index i
        where i.indrelid = c.conrelid
          and i.indpred is null
          and (i.indkey::int2[])[0:cardinality(c.conkey) - 1] @> c.conkey
      )
  $$,
  'every link between tables has an index'
);

select is_empty(
  $$
    select relname from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and (
        not exists (select 1 from pg_constraint where conrelid = c.oid and contype = 'p')
        or not exists (
          select 1 from pg_attribute
          where attrelid = c.oid and attname in ('created_at', 'assigned_at') and attnotnull and atthasdef
        )
      )
  $$,
  'every table has a primary key and an automatic creation time'
);

-- Exactly what signed-in people may touch. A new right anywhere makes these lists fail. ----------

select bag_eq(
  $$
    select c.relname::text, a.privilege_type::text, '(whole table)'
    from pg_class c cross join lateral aclexplode(c.relacl) a
    where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace)
      and a.grantee = 'authenticated'::regrole and a.privilege_type <> 'SELECT'
    union all
    select c.relname, a.privilege_type, string_agg(att.attname, ', ' order by att.attnum)
    from pg_attribute att
    join pg_class c on c.oid = att.attrelid
    cross join lateral aclexplode(att.attacl) a
    where c.relnamespace in ('public'::regnamespace, 'private'::regnamespace)
      and a.grantee = 'authenticated'::regrole
    group by 1, 2
  $$,
  $$
    values
      ('profiles', 'UPDATE', 'full_name, status'),
      ('customers', 'UPDATE', 'city'),
      ('vehicle_types', 'INSERT', 'id, name, sort_order, is_active'),
      ('vehicle_types', 'UPDATE', 'name, sort_order, is_active'),
      ('bookings', 'INSERT', 'customer_id, trip_type, vehicle_type_id, pickup_address, drop_address, pickup_at, return_at, notes, request_id'),
      ('notifications', 'UPDATE', 'read_at'),
      ('push_tokens', 'DELETE', '(whole table)'),
      ('notification_settings', 'INSERT', 'profile_id, bookings, chat'),
      ('notification_settings', 'UPDATE', 'bookings, chat'),
      ('messages', 'INSERT', 'conversation_id, sender_id, body, client_id, image_path')
  $$,
  'signed-in people can write only to the listed columns'
);

select is_empty(
  $$
    select c.relname from pg_class c
    where c.relnamespace = 'private'::regnamespace and c.relkind in ('r', 'v', 'm')
      and (
        has_table_privilege('authenticated', c.oid, 'select, insert, update, delete, truncate')
        or has_any_column_privilege('authenticated', c.oid, 'select, insert, update')
        or has_table_privilege('service_role', c.oid, 'select, insert, update, delete, truncate')
      )
  $$,
  'the private admin list is out of reach for the app and for server code'
);

select bag_eq(
  $$
    select p.proname::text from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and has_function_privilege('authenticated', p.oid, 'execute')
  $$,
  $$
    values ('my_role'), ('start_trip'), ('cancel_booking'), ('trip_details'), ('register_push_token'),
      ('admin_bookings'), ('admin_dashboard'), ('set_my_availability'), ('advance_trip'), ('trip_progress'),
      ('share_location'), ('my_dashboard'), ('my_earnings'), ('open_chat'), ('mark_chat_read'), ('my_chats'),
      ('admin_report'), ('export_bookings'), ('delete_my_account'),
      ('app_rules'), ('apply_as_driver'), ('decide_driver'), ('admin_drivers'), ('set_my_photo'),
      ('open_bookings'), ('make_offer'), ('withdraw_offer'), ('booking_offers'), ('my_offer_counts'), ('choose_offer'),
      ('give_back_trip'), ('end_trip'), ('pay_test'), ('report_problem'), ('admin_complaints'), ('decide_complaint')
  $$,
  'the app can call only the listed actions'
);

select bag_eq(
  $$
    select p.proname::text from pg_proc p
    where p.pronamespace = 'private'::regnamespace
      and has_function_privilege('authenticated', p.oid, 'execute')
  $$,
  $$
    values ('active_user_id'), ('is_admin'), ('my_role'), ('my_supplier_id'), ('my_driver_id'),
      ('my_assigned_booking_ids'), ('start_trip'), ('cancel_booking'), ('trip_details'), ('register_push_token'),
      ('admin_bookings'), ('admin_dashboard'), ('set_my_availability'), ('advance_trip'), ('trip_progress'),
      ('share_location'), ('my_dashboard'), ('my_earnings'), ('open_chat'), ('mark_chat_read'), ('my_chats'),
      ('admin_report'), ('export_bookings'), ('my_driver_photos'), ('my_conversation_ids'), ('is_chat_open'),
      ('may_add_chat_image'), ('delete_my_account'), ('may_add_paper'),
      ('app_rules'), ('apply_as_driver'), ('decide_driver'), ('admin_drivers'), ('set_my_photo'),
      ('open_bookings'), ('make_offer'), ('withdraw_offer'), ('booking_offers'), ('my_offer_counts'), ('choose_offer'),
      ('give_back_trip'), ('end_trip'), ('pay_test'), ('report_problem'), ('admin_complaints'), ('decide_complaint')
  $$,
  'signed-in people can run only the listed internal functions, each of which checks who is asking'
);

select is_empty(
  $$
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prosecdef
  $$,
  'no action the app calls directly runs with the owner''s rights'
);

select bag_eq(
  $$
    select p.proname::text from pg_proc p
    where p.pronamespace = 'private'::regnamespace and p.prosecdef
      and not has_function_privilege('authenticated', p.oid, 'execute')
      and not has_function_privilege('service_role', p.oid, 'execute')
  $$,
  $$
    values
      ('handle_verified_phone'), ('log_booking_status'), ('guard_sensitive_change'), ('guard_payment'),
      ('log_admin_activity'), ('forget_location'), ('guard_message'), ('queue_push'),
      ('notify'), ('notify_admins'), ('notify_booking_change'), ('notify_assignment'),
      ('notify_application'), ('notify_message'), ('clear_chat_notification'),
      ('close_offers'), ('drop_open_work'), ('notify_offer')
  $$,
  'these functions run with the owner''s rights and can be called by nobody, only by a trigger or each other'
);

select is_empty(
  $$
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and (p.prosrc ~* '\mexecute\M' or pg_get_userbyid(p.proowner) <> 'postgres')
  $$,
  'every function belongs to the database owner, and none runs text as SQL'
);

select is_empty(
  $$
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
      and coalesce(p.proconfig, '{}') <> array['search_path=""']
  $$,
  'every function has a locked search path'
);

-- Things added later start closed as well -------------------------------------------------------

create table public.added_later (id int);
create function public.added_later() returns int language sql as $$ select 1 $$;
create sequence public.added_later_seq;

select is_empty(
  $$
    select r.role from (values ('anon'), ('authenticated'), ('service_role')) r (role)
    where has_table_privilege(r.role, 'public.added_later', 'select, insert, update, delete, truncate')
      or has_function_privilege(r.role, 'public.added_later()', 'execute')
      or has_sequence_privilege(r.role, 'public.added_later_seq', 'usage, select, update')
  $$,
  'a table, function or sequence added later is closed until someone opens it'
);

select * from finish();
rollback;
