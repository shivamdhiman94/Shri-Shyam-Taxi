-- Admin rights need an authenticator app, and the database itself checks that on every request.
-- 12_unauthorized_access_test.sql also tries every table and action as an admin without that step.
begin;
\ir fixtures.psql
select no_plan();

-- What the sign-in token must say -----------------------------------------------------------------

-- Whether a token with these contents has admin rights. Also checks that "is an admin" and "can read
-- all 5 bookings" always go together.
create function tests.is_admin_with(p_token jsonb) returns boolean
language plpgsql as $$
declare
  v_admin boolean;
  v_reads_all boolean;
begin
  perform set_config('request.jwt.claims', p_token::text, true);
  perform set_config('role', 'authenticated', true);
  v_admin := private.is_admin();
  v_reads_all := (select count(*) = 5 from public.bookings);
  perform tests.logout();
  if v_admin is distinct from v_reads_all then
    raise exception 'is_admin() says %, but reading every booking is %', v_admin, v_reads_all;
  end if;
  return v_admin;
end;
$$;

create function tests.is_admin(p_person text) returns boolean
language sql as $$
  select tests.is_admin_with(
    jsonb_build_object(
      'sub', tests.id(p_person), 'role', 'authenticated', 'aal', 'aal2', 'amr', tests.codes(interval '1 minute')
    )
  );
$$;

select is(tests.is_admin('admin'), true, 'an admin who passed the second step has admin rights');
select is(
  tests.is_admin_with(jsonb_build_object('sub', tests.id('admin'), 'role', 'authenticated') || token::jsonb),
  false, format('an admin has no rights with a token that has %s', what)
)
from (values
  ('no word about the second step', '{}'),
  ('an empty second step', '{"aal": null}'),
  ('only the first step', '{"aal": "aal1"}'),
  ('the second step only in the account details',
    '{"aal": "aal1", "user_metadata": {"aal": "aal2"}, "app_metadata": {"aal": "aal2"}}'),
  ('the second step only in the list of sign-in methods',
    '{"aal": "aal1", "amr": [{"method": "totp", "timestamp": 1}]}'),
  ('the second step but no code', '{"aal": "aal2"}'),
  ('the second step and a list without a code', '{"aal": "aal2", "amr": [{"method": "password", "timestamp": 9999999999}]}'),
  ('the second step and a damaged list', '{"aal": "aal2", "amr": "totp"}'),
  ('a code from 13 hours ago', jsonb_build_object('aal', 'aal2', 'amr', tests.codes(interval '13 hours'))::text)
) as tokens (what, token);

select bag_eq(
  $$
    select proname::text from pg_proc
    where pronamespace in ('public'::regnamespace, 'private'::regnamespace) and prosrc ~ 'private\.admins'
    union all
    select policyname from pg_policies where concat(qual, with_check) ~ 'admins'
  $$,
  $$ values ('is_admin'), ('my_role'), ('admin_dashboard'), ('notify_admins'), ('notify_message'),
    ('delete_my_account'), ('apply_as_driver') $$,
  'only is_admin() decides. The others show the right screens, count customers, find who gets a notification and keep the '
    || 'accounts of admins'
);

-- Getting on the admin list -------------------------------------------------------------------------

-- The command from supabase/README.md. Returns how many people it added.
create function tests.make_admin(p_phone text) returns bigint
language sql as $$
  with added as (
    insert into private.admins (profile_id, authenticator_id)
    select p.id, f.id
    from public.profiles p
    join auth.mfa_factors f on f.user_id = p.id and f.factor_type = 'totp' and f.status = 'verified'
    where p.phone = p_phone
    returning 1
  )
  select count(*) from added;
$$;

select throws_ok(
  $$ insert into private.admins (profile_id) values (tests.id('customer_b')) $$,
  '23502', null, 'nobody can be put on the admin list without an authenticator app'
);
select is(tests.make_admin('+911000000002'), 0::bigint, 'the command in the README does not do it either');
select tests.add_authenticator('b_unfinished', 'customer_b', p_status => 'unverified');
select tests.add_authenticator('b_sms', 'customer_b', 'phone');
select is(
  tests.make_admin('+911000000002'), 0::bigint,
  'an app that was never confirmed with a code does not count, and neither do codes by SMS'
);
select tests.add_authenticator('b_app', 'customer_b');
select is(tests.make_admin('+911000000002'), 1::bigint, 'once the authenticator app is set up, the owner can add the person');
select is(tests.is_admin('customer_b'), true, 'who then has admin rights after the second step');

-- If the list itself were wrong -------------------------------------------------------------------------

create function tests.is_admin_tied_to(p_authenticator text) returns boolean
language plpgsql as $$
begin
  update private.admins set authenticator_id = tests.id(p_authenticator) where profile_id = tests.id('customer_b');
  return tests.is_admin('customer_b');
end;
$$;

select tests.add_authenticator('a_app', 'customer_a');
select is(tests.is_admin_tied_to(app), false, format('being tied to %s gives no rights', what))
from (values
  ('codes by SMS', 'b_sms'),
  ('an app that was never confirmed', 'b_unfinished'),
  ('someone else''s app', 'a_app')
) as authenticators (what, app);
select is(tests.is_admin_tied_to('b_app'), true, 'being tied to their own confirmed app does');

-- A stranger gets hold of the admin's phone number, for example with a replacement SIM card -------------

delete from auth.mfa_factors where id = tests.id('admin_app');
select is(
  tests.is_admin('admin'), false,
  'removing the authenticator app ends admin rights at once, even in a session that passed the second step'
);
select is_empty(
  $$ select 1 from private.admins where profile_id = tests.id('admin') $$,
  'and takes the person off the admin list'
);
select tests.add_authenticator('strangers_app', 'admin');
select is(tests.is_admin('admin'), false, 'an app that is set up later does not bring the rights back');

select * from finish();
rollback;
