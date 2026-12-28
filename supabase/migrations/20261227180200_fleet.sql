-- 3 of 7. Fleet: vehicle types, and each supplier's drivers and vehicles.

create table public.vehicle_types (
  id text primary key,
  name text not null unique,
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint vehicle_types_id_format check (id ~ '^[a-z][a-z0-9_]{1,30}$'),
  constraint vehicle_types_name_length check (char_length(btrim(name)) between 1 and 50)
);

-- Same names and order as the app's vehicle list (mobile/src/data/vehicles.ts).
insert into public.vehicle_types (id, name, sort_order) values
  ('hatchback', 'Hatchback', 1),
  ('sedan', 'Sedan', 2),
  ('ertiga', 'Ertiga', 3),
  ('suv', 'SUV', 4),
  ('innova', 'INNOVA', 5),
  ('innova_crysta', 'INNOVA CRYSTA', 6),
  ('force_traveller', 'FORCE Traveller', 7),
  ('bus', 'Bus', 8);

create table public.drivers (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null default auth.uid() references public.suppliers (id) on delete restrict,
  profile_id uuid references public.profiles (id) on delete set null,
  full_name text not null,
  phone text not null,
  license_number text,
  license_expires_on date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint drivers_full_name_length check (char_length(btrim(full_name)) between 1 and 100),
  constraint drivers_phone_format check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  constraint drivers_license_format check (license_number ~ '^[A-Z0-9][A-Z0-9 /-]{4,24}$'),
  -- Lets booking_assignments prove that a driver belongs to the assigned supplier.
  constraint drivers_id_supplier_key unique (id, supplier_id)
);
comment on column public.drivers.profile_id is
  'The driver''s own login. Empty until the driver accepts the supplier''s invite.';

create index drivers_supplier_id_idx on public.drivers (supplier_id);
create index drivers_profile_id_idx on public.drivers (profile_id);
-- A driver works for one supplier at a time, and appears once in that supplier's active list.
create unique index drivers_one_active_supplier_key on public.drivers (profile_id) where is_active;
create unique index drivers_active_phone_key on public.drivers (supplier_id, phone) where is_active;

create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null default auth.uid() references public.suppliers (id) on delete restrict,
  vehicle_type_id text not null references public.vehicle_types (id) on delete restrict,
  registration_number text not null,
  model text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint vehicles_registration_format check (registration_number ~ '^[A-Z0-9]{5,11}$'),
  constraint vehicles_model_length check (char_length(btrim(model)) between 1 and 80),
  constraint vehicles_id_supplier_key unique (id, supplier_id)
);

create index vehicles_supplier_id_idx on public.vehicles (supplier_id);
create index vehicles_vehicle_type_id_idx on public.vehicles (vehicle_type_id);
create unique index vehicles_active_registration_key
  on public.vehicles (registration_number) where is_active;

create trigger set_updated_at before update on public.vehicle_types
  for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.drivers
  for each row execute function private.set_updated_at();
create trigger set_updated_at before update on public.vehicles
  for each row execute function private.set_updated_at();

alter table public.vehicle_types enable row level security;
alter table public.drivers enable row level security;
alter table public.vehicles enable row level security;
revoke all on public.vehicle_types, public.drivers, public.vehicles from anon, authenticated;
