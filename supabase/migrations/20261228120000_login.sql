-- Login: mobile number + password, with an OTP by SMS for new accounts and forgotten passwords.
-- Supabase Auth stores the passwords (bcrypt), makes and checks the OTPs, and runs the sessions.

-- ---------------------------------------------------------------------------------------------
-- A password counts only if it was set after the number was verified.
--
-- Anyone can start a sign-up with someone else's number and a password of their own. Without this,
-- that password would start working as soon as the real owner verified the number.
-- ---------------------------------------------------------------------------------------------

create function private.drop_unverified_password()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.encrypted_password := null;
  return new;
end;
$$;

create trigger drop_unverified_password
  before update on auth.users
  for each row
  when (old.phone_confirmed_at is null and new.phone_confirmed_at is not null)
  execute function private.drop_unverified_password();

-- ---------------------------------------------------------------------------------------------
-- Limits how many OTP messages one number can get: 5 an hour and 10 a day.
-- Supabase Auth adds its own limits: a wait between messages, and limits per internet address.
-- ---------------------------------------------------------------------------------------------

create table private.otp_messages (
  id bigint generated always as identity primary key,
  phone text not null,
  created_at timestamptz not null default now(),
  constraint otp_messages_phone_format check (phone ~ '^\+[1-9][0-9]{7,14}$')
);
create index otp_messages_phone_idx on private.otp_messages (phone, created_at);
create index otp_messages_created_at_idx on private.otp_messages (created_at);
alter table private.otp_messages enable row level security;
revoke all on private.otp_messages from anon, authenticated, service_role;

-- Counts the message and answers whether it may be sent.
create function private.allow_otp_message(p_phone text)
returns boolean
language plpgsql security definer
set search_path = ''
as $$
begin
  -- Two requests for the same number wait for each other, so they cannot both take the last place.
  perform pg_advisory_xact_lock(hashtextextended('otp:' || p_phone, 0));

  delete from private.otp_messages where created_at < now() - interval '1 day';

  if (select count(*) >= 10 or count(*) filter (where created_at > now() - interval '1 hour') >= 5
      from private.otp_messages where phone = p_phone) then
    return false;
  end if;

  insert into private.otp_messages (phone) values (p_phone);
  return true;
end;
$$;

create function public.allow_otp_message(phone text)
returns boolean language sql set search_path = ''
as $$ select private.allow_otp_message(phone); $$;

-- Only the "send-sms" server function may ask. The app cannot.
grant usage on schema private to service_role;
grant execute on function private.allow_otp_message, public.allow_otp_message to service_role;
