import type { Car, CarForm, DriverForm, DriverRecord } from '../types';
import { check } from './action';
import { AppProblem, server } from './supabase';

type DriverRow = {
  id: string;
  supplier_id: string;
  profile_id: string | null;
  full_name: string;
  phone: string;
  license_number: string | null;
  license_expires_on: string | null;
  is_active: boolean;
  is_available: boolean;
  usual_vehicle_id: string | null;
  photo_path: string | null;
  suppliers?: { business_name: string } | null;
};
type CarRow = {
  id: string;
  supplier_id: string;
  vehicle_type_id: string;
  registration_number: string;
  model: string | null;
  is_active: boolean;
  suppliers?: { business_name: string } | null;
};
const DRIVER =
  'id, supplier_id, profile_id, full_name, phone, license_number, license_expires_on, is_active, is_available, ' +
  'usual_vehicle_id, photo_path, suppliers(business_name)';
const CAR = 'id, supplier_id, vehicle_type_id, registration_number, model, is_active, suppliers(business_name)';
const MOST = 500;

// Without a supplier, every record the person may see: an admin sees all. A driver without a number deleted the account.
export async function loadDrivers(supplierId?: string): Promise<DriverRecord[]> {
  let query = server().from('drivers').select(DRIVER).not('phone', 'is', null);
  if (supplierId) query = query.eq('supplier_id', supplierId);
  const { data, error, status } = await query
    .order('is_active', { ascending: false })
    .order('full_name')
    .limit(MOST)
    .overrideTypes<DriverRow[], { merge: false }>();
  check(error, status);
  return (data ?? []).map((row) => ({
    id: row.id,
    supplierId: row.supplier_id,
    supplier: row.suppliers?.business_name ?? null,
    hasLogin: row.profile_id !== null,
    name: row.full_name,
    phone: row.phone,
    licence: row.license_number,
    licenceUntil: row.license_expires_on,
    active: row.is_active,
    available: row.is_available,
    usualVehicleId: row.usual_vehicle_id,
    photo: row.photo_path,
  }));
}

export async function loadCars(supplierId?: string): Promise<Car[]> {
  let query = server().from('vehicles').select(CAR);
  if (supplierId) query = query.eq('supplier_id', supplierId);
  const { data, error, status } = await query
    .order('is_active', { ascending: false })
    .order('registration_number')
    .limit(MOST)
    .overrideTypes<CarRow[], { merge: false }>();
  check(error, status);
  return (data ?? []).map((row) => ({
    id: row.id,
    supplierId: row.supplier_id,
    supplier: row.suppliers?.business_name ?? null,
    vehicle: row.vehicle_type_id,
    registration: row.registration_number,
    model: row.model,
    active: row.is_active,
  }));
}

type Answer = { data: { id: string }[] | null; error: { code: string; message: string } | null; status: number };
function saved({ data, error, status }: Answer, twice: string): string {
  if (error?.code === '23505') throw new AppProblem(twice);
  check(error, status);
  if (!data?.length) throw new AppProblem('This can no longer be changed.');
  return data[0].id;
}

const TWICE_DRIVER = 'You already have an active driver with this number or licence.';
const TWICE_CAR = 'This registration number is already in use.';

export async function saveDriver(supplierId: string, id: string | null, form: DriverForm): Promise<string> {
  const values = {
    full_name: form.name.trim(),
    phone: `+91${form.phone}`,
    license_number: form.licence.trim().toUpperCase() || null,
    license_expires_on: form.licenceUntil || null,
  };
  const table = server().from('drivers');
  if (!id) {
    const made = saved(await table.insert({ supplier_id: supplierId, ...values }).select('id'), TWICE_DRIVER);
    if (form.usualVehicleId) await changeDriver(made, { usual_vehicle_id: form.usualVehicleId });
    return made;
  }
  const changes = { ...values, usual_vehicle_id: form.usualVehicleId };
  return saved(await table.update(changes).eq('id', id).select('id'), TWICE_DRIVER);
}

type DriverChange = { is_active?: boolean; photo_path?: string; usual_vehicle_id?: string | null };
export async function changeDriver(id: string, change: DriverChange): Promise<void> {
  saved(await server().from('drivers').update(change).eq('id', id).select('id'), TWICE_DRIVER);
}

export async function saveCar(supplierId: string, id: string | null, form: CarForm): Promise<string> {
  const values = {
    vehicle_type_id: form.vehicle,
    registration_number: form.registration.replace(/[^a-z0-9]/gi, '').toUpperCase(),
    model: form.model.trim() || null,
  };
  const table = server().from('vehicles');
  return saved(
    id
      ? await table.update(values).eq('id', id).select('id')
      : await table.insert({ supplier_id: supplierId, ...values }).select('id'),
    TWICE_CAR,
  );
}

export async function setCarActive(id: string, active: boolean): Promise<void> {
  saved(await server().from('vehicles').update({ is_active: active }).eq('id', id).select('id'), TWICE_CAR);
}
