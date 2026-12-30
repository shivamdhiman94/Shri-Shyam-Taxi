import type {
  Activity,
  AdminBooking,
  AdminDashboard,
  BookingFilter,
  BookingStatus,
  Payment,
  PaymentForm,
  Person,
  SupplierRecord,
  SupplierStatus,
} from '../types';
import { action, check } from './action';
import { AppProblem, server } from './supabase';

export const ADMIN_PAGE = 20;

export const loadAdminDashboard = () => action<AdminDashboard>('admin_dashboard');

type Row = {
  id: string;
  booking_number: number;
  status: BookingStatus;
  trip_type: 'one_way' | 'round_trip';
  vehicle_type_id: string;
  pickup_address: string;
  drop_address: string;
  pickup_at: string;
  return_at: string | null;
  fare_amount: number | null;
  notes: string | null;
  created_at: string;
  customer_id: string;
  customer_name: string | null;
  customer_phone: string | null;
  supplier_id: string | null;
  supplier_name: string | null;
  driver_id: string | null;
  driver_name: string | null;
  vehicle_id: string | null;
  vehicle_registration: string | null;
  received: number;
};
const toBooking = (row: Row): AdminBooking => ({
  id: row.id,
  number: row.booking_number,
  status: row.status,
  trip: row.trip_type === 'round_trip' ? 'Round Trip' : 'One Way',
  vehicle: row.vehicle_type_id,
  from: row.pickup_address,
  to: row.drop_address,
  pickupAt: new Date(row.pickup_at),
  returnAt: row.return_at ? new Date(row.return_at) : null,
  fare: row.fare_amount,
  notes: row.notes,
  postedAt: new Date(row.created_at),
  customerId: row.customer_id,
  customer: row.customer_name,
  customerPhone: row.customer_phone,
  supplierId: row.supplier_id,
  supplier: row.supplier_name,
  driverId: row.driver_id,
  driver: row.driver_name,
  carId: row.vehicle_id,
  car: row.vehicle_registration,
  received: row.received,
});

export async function loadAdminBookings(
  filter: BookingFilter,
  { before, size = ADMIN_PAGE }: { before?: number; size?: number } = {},
): Promise<{ bookings: AdminBooking[]; more: boolean }> {
  const rows = await action<Row[]>('admin_bookings', {
    search: filter.search,
    statuses: filter.statuses,
    trip: filter.trip && (filter.trip === 'Round Trip' ? 'round_trip' : 'one_way'),
    from_date: filter.from || null,
    to_date: filter.to || null,
    before: before ?? null,
    size: size + 1,
  });
  return { bookings: rows.slice(0, size).map(toBooking), more: rows.length > size };
}

export async function loadAdminBooking(id: string): Promise<AdminBooking | null> {
  const found = await server()
    .from('bookings')
    .select('booking_number')
    .eq('id', id)
    .maybeSingle<{ booking_number: number }>();
  check(found.error, found.status);
  if (!found.data) return null;
  const number = found.data.booking_number;
  const rows = await action<Row[]>('admin_bookings', { search: String(number), size: 200 });
  const row = rows.find((one) => one.id === id);
  return row ? toBooking(row) : null;
}

export const confirmBooking = (id: string, fare: number) => action('confirm_booking', { booking_id: id, fare });
export const setFare = (id: string, fare: number, old: number | null) =>
  action('set_fare', { booking_id: id, fare, old_fare: old });
export const assignBooking = (id: string, supplier: string, driver: string | null, car: string | null) =>
  action('assign_booking', { booking_id: id, supplier_id: supplier, driver_id: driver, vehicle_id: car });
export const unassignBooking = (id: string, reason: string) =>
  action('unassign_booking', { booking_id: id, reason });
export const cancelAsAdmin = (id: string, reason: string) => action('cancel_booking', { booking_id: id, reason });

// Who had the booking before and has it now, the newest first.
export type Assignment = {
  supplier: string;
  driver: string | null;
  car: string | null;
  at: Date;
  endedAt: Date | null;
};
export async function loadAssignments(id: string): Promise<Assignment[]> {
  type AssignmentRow = {
    assigned_at: string;
    ended_at: string | null;
    suppliers: { business_name: string };
    drivers: { full_name: string } | null;
    vehicles: { registration_number: string } | null;
  };
  const { data, error, status } = await server()
    .from('booking_assignments')
    .select(
      'assigned_at, ended_at, suppliers(business_name), drivers!booking_assignments_driver_fkey(full_name), ' +
        'vehicles!booking_assignments_vehicle_fkey(registration_number)',
    )
    .eq('booking_id', id)
    .order('assigned_at', { ascending: false })
    .overrideTypes<AssignmentRow[], { merge: false }>();
  check(error, status);
  return (data ?? []).map((row) => ({
    supplier: row.suppliers.business_name,
    driver: row.drivers?.full_name ?? null,
    car: row.vehicles?.registration_number ?? null,
    at: new Date(row.assigned_at),
    endedAt: row.ended_at ? new Date(row.ended_at) : null,
  }));
}

// Payments -------------------------------------------------------------------------------------------

type PaymentRow = {
  id: string;
  amount: number;
  method: 'cash' | 'upi';
  upi_reference: string | null;
  status: Payment['status'];
  note: string | null;
  paid_at: string;
  bookings: { booking_number: number } | null;
};
// Customers get the payments of their own bookings, admins all.
export async function loadPayments(
  filter: { bookingId?: string; method?: 'cash' | 'upi'; before?: Date } = {},
): Promise<{ payments: Payment[]; more: boolean }> {
  let query = server()
    .from('payments')
    .select('id, amount, method, upi_reference, status, note, paid_at, bookings(booking_number)');
  if (filter.bookingId) query = query.eq('booking_id', filter.bookingId);
  if (filter.method) query = query.eq('method', filter.method);
  if (filter.before) query = query.lt('paid_at', filter.before.toISOString());
  const { data, error, status } = await query
    .order('paid_at', { ascending: false })
    .limit(ADMIN_PAGE + 1)
    .overrideTypes<PaymentRow[], { merge: false }>();
  check(error, status);
  return {
    payments: (data ?? []).slice(0, ADMIN_PAGE).map((row) => ({
      id: row.id,
      amount: row.amount,
      method: row.method,
      reference: row.upi_reference,
      status: row.status,
      note: row.note,
      at: new Date(row.paid_at),
      booking: row.bookings?.booking_number ?? null,
    })),
    more: (data?.length ?? 0) > ADMIN_PAGE,
  };
}

// "requestId" stays the same when the same form is sent again.
export async function recordPayment(bookingId: string, requestId: string, form: PaymentForm): Promise<void> {
  const { error, status } = await server()
    .from('payments')
    .insert({
      booking_id: bookingId,
      request_id: requestId,
      amount: Number(form.amount),
      method: form.method,
      upi_reference: form.method === 'upi' ? form.reference.trim() : null,
    });
  if (error?.code === '23505') {
    // An earlier try arrived, or the UPI number belongs to another payment.
    if (error.message.includes('payments_request_id_key')) return;
    throw new AppProblem('This UPI reference is already recorded.');
  }
  check(error, status);
}

export async function takeBackPayment(id: string, to: 'refunded' | 'void'): Promise<void> {
  const { data, error, status } = await server().from('payments').update({ status: to }).eq('id', id).select('id');
  check(error, status);
  if (!data?.length) throw new AppProblem('This payment was changed already.');
}

// People ------------------------------------------------------------------------------------------------

const quoted = (text: string) => `"%${text.replace(/[\\%_]/g, '\\$&').replace(/[\\"]/g, '\\$&')}%"`;

type PersonRow = {
  id: string;
  full_name: string | null;
  phone: string | null;
  status: Person['status'];
  created_at: string;
  customers: { city: string | null } | null;
  suppliers: { status: SupplierStatus } | null;
};
export async function loadPeople(search: string, before?: Date): Promise<{ people: Person[]; more: boolean }> {
  let query = server()
    .from('profiles')
    .select('id, full_name, phone, status, created_at, customers(city), suppliers(status)')
    // Deleted accounts have no number.
    .not('phone', 'is', null);
  if (search.trim()) {
    const digits = search.replace(/\D/g, '');
    const parts = [`full_name.ilike.${quoted(search.trim())}`];
    if (digits.length >= 3) parts.push(`phone.like.${quoted(digits)}`);
    query = query.or(parts.join(','));
  }
  if (before) query = query.lt('created_at', before.toISOString());
  const { data, error, status } = await query
    .order('created_at', { ascending: false })
    .limit(ADMIN_PAGE + 1)
    .overrideTypes<PersonRow[], { merge: false }>();
  check(error, status);
  return {
    people: (data ?? []).slice(0, ADMIN_PAGE).map((row) => ({
      id: row.id,
      name: row.full_name,
      phone: row.phone,
      status: row.status,
      city: row.customers?.city ?? null,
      supplier: row.suppliers?.status === 'approved',
      since: new Date(row.created_at),
    })),
    more: (data?.length ?? 0) > ADMIN_PAGE,
  };
}

export async function setPersonStatus(id: string, to: Person['status']): Promise<void> {
  const { data, error, status } = await server().from('profiles').update({ status: to }).eq('id', id).select('id');
  check(error, status);
  if (!data?.length) throw new AppProblem('This account was not changed.');
}

type SupplierRow = {
  id: string;
  business_name: string;
  city: string;
  status: SupplierStatus;
  created_at: string;
  profiles: { full_name: string | null; phone: string | null; status: Person['status'] };
};
export async function loadSuppliers(only?: SupplierStatus): Promise<SupplierRecord[]> {
  let query = server()
    .from('suppliers')
    .select('id, business_name, city, status, created_at, profiles(full_name, phone, status)');
  if (only) query = query.eq('status', only);
  const { data, error, status } = await query
    .order('created_at', { ascending: false })
    .limit(500)
    .overrideTypes<SupplierRow[], { merge: false }>();
  check(error, status);
  // Deleted accounts have no number.
  return (data ?? []).filter((row) => row.profiles.phone).map((row) => ({
    id: row.id,
    business: row.business_name,
    city: row.city,
    status: row.status,
    name: row.profiles.full_name,
    phone: row.profiles.phone,
    blocked: row.profiles.status === 'blocked',
    since: new Date(row.created_at),
  }));
}

// "from" is the status the admin saw, so that two admins do not decide against each other.
export async function decideSupplier(id: string, from: SupplierStatus, to: SupplierStatus): Promise<void> {
  const { data, error, status } = await server()
    .from('suppliers')
    .update({ status: to })
    .eq('id', id)
    .eq('status', from)
    .select('id');
  check(error, status);
  if (!data?.length) throw new AppProblem('Someone else decided about this already.');
}

// Activity log ----------------------------------------------------------------------------------------------

type ActivityRow = {
  id: number;
  action: string;
  record_type: string;
  record_key: string;
  previous: Record<string, unknown> | null;
  current: Record<string, unknown> | null;
  changed: string[];
  created_at: string;
  profiles: { full_name: string | null; phone: string | null } | null;
};
export async function loadActivity(before?: number): Promise<{ activity: Activity[]; more: boolean }> {
  let query = server()
    .from('admin_activity')
    .select('id, action, record_type, record_key, previous, current, changed, created_at, profiles(full_name, phone)');
  if (before) query = query.lt('id', before);
  const { data, error, status } = await query
    .order('id', { ascending: false })
    .limit(ADMIN_PAGE + 1)
    .overrideTypes<ActivityRow[], { merge: false }>();
  check(error, status);
  return {
    activity: (data ?? []).slice(0, ADMIN_PAGE).map((row) => ({
      id: row.id,
      action: row.action,
      type: row.record_type,
      record: row.record_key,
      previous: row.previous ?? {},
      current: row.current ?? {},
      changed: row.changed,
      who: row.profiles?.full_name ?? row.profiles?.phone ?? 'Owner (dashboard)',
      at: new Date(row.created_at),
    })),
    more: (data?.length ?? 0) > ADMIN_PAGE,
  };
}
