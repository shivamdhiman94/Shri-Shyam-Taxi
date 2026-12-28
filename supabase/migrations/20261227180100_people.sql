-- 2 of 7. People: a profile for each verified phone number, customer and supplier records,
-- and the private admin list.
--
-- Tables in this file and the next three are created fully locked. Migration 6 opens them.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  phone text unique,
  full_name text,
  status public.account_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_phone_format check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  constraint profiles_full_name_length check (char_length(btrim(full_name)) between 1 and 100)
);
comment on column public.profiles.phone is
  'Copied from Supabase Auth once the OTP is verified. Nobody can edit it in the app.';

create table public.customers (
  id uuid primary key references public.profiles (id) on delete cascade,
  city text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customers_city_length check (char_length(btrim(city)) between 1 and 100)
);

create table public.suppliers (
  id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  business_name text not null,
  city text not null,
  status public.supplier_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint suppliers_business_name_length check (char_length(btrim(business_name)) between 2 and 120),
  constraint suppliers_city_length check (char_length(btrim(city)) between 1 and 100)
);
comment on column public.suppliers.status is
  'A new application is always "pending". Only an admin can approve it.';

create index suppliers_status_idx on public.suppliers (status);

-- Being in this list is one half of admin access; private.is_admin() checks the other half.
-- Only the project owner can add a row, from the Supabase dashboard. No app action can.
--
-- Each admin is tied to one authenticator app, which must exist before they are added. Otherwise
-- whoever got hold of an admin's phone number first could set up their own and become the admin.
-- Removing the app in Supabase Auth also removes the admin.
create table private.admins (
  profile_id uuid primary key references public.profiles (id) on delete cascade,
  authenticator_id uuid not null unique references auth.mfa_factors (id) on delete cascade,
  created_at timestamptz not null default now()
);

create trigger set_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.customers
  for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.suppliers
  for each row execute function private.set_updated_at();

alter table public.profiles enable row level security;
alter table public.customers enable row level security;
alter table public.suppliers enable row level security;
revoke all on public.profiles, public.customers, public.suppliers from anon, authenticated;

-- No rules follow for this one: nobody reads or changes it through the API.
alter table private.admins enable row level security;

-- Supabase creates the login record when an OTP is requested, before it is verified.
-- Waiting for the verified phone keeps unverified numbers out of our tables.
create function private.handle_verified_phone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text := '+' || ltrim(new.phone, '+');
begin
  -- Deleting an account scrambles its number in Supabase Auth, so drop it here as well.
  if v_phone !~ '^\+[1-9][0-9]{7,14}$' then
    v_phone := null;
  end if;

  insert into public.profiles (id, phone)
  values (new.id, v_phone)
  on conflict (id) do update set phone = excluded.phone;

  insert into public.customers (id)
  values (new.id)
  on conflict (id) do nothing;

  return null;
end;
$$;

create trigger on_phone_verified_at_sign_up
  after insert on auth.users
  for each row
  when (new.phone_confirmed_at is not null)
  execute function private.handle_verified_phone();

create trigger on_phone_verified_or_changed
  after update on auth.users
  for each row
  when (
    new.phone_confirmed_at is not null
    and (old.phone_confirmed_at is null or old.phone is distinct from new.phone)
  )
  execute function private.handle_verified_phone();
