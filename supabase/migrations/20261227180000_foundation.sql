-- 1 of 7. Foundation: close Supabase's open defaults, then create the shared types.

-- By default Supabase lets the app reach every new table and function in "public".
-- Turn that off, so anything these migrations do not grant by name stays closed.
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on functions from anon, authenticated, service_role;
alter default privileges for role postgres
  revoke execute on functions from public;

-- Internal helpers and the admin list live in "private". The API does not expose this schema.
-- Signed-in users need "usage" only so that the access rules can call the helpers.
create schema private;
grant usage on schema private to authenticated;

create type public.account_status as enum ('active', 'blocked');
create type public.supplier_status as enum ('pending', 'approved', 'rejected', 'suspended');
create type public.trip_type as enum ('one_way', 'round_trip');
create type public.booking_status as enum (
  'pending', 'confirmed', 'assigned', 'on_trip', 'completed', 'cancelled', 'expired'
);
create type public.payment_method as enum ('cash', 'upi');
create type public.payment_status as enum ('received', 'refunded', 'void');
create type public.device_platform as enum ('android', 'ios');

create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
