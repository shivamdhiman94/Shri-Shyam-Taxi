import type {
  Activity,
  AdminBooking,
  AdminComplaint,
  AdminDashboard,
  AdminDriver,
  ApplicationStatus,
  BookingFilter,
  BookingStatus,
  Outcome,
  Payment,
  Person,
  Reason,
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
  driver_name: string | null;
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
  // The account of a driver has the id of the person.
  driverId: row.supplier_id,
  driver: row.driver_name,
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

export const cancelAsAdmin = (id: string, reason: string) => action('cancel_booking', { booking_id: id, reason });

// Whom the customer chose, also those who gave the trip back. The newest first.
export type Assignment = {
  driver: string;
  car: string | null;
  at: Date;
  endedAt: Date | null;
};
export async function loadAssignments(id: string): Promise<Assignment[]> {
  type AssignmentRow = {
    assigned_at: string;
    ended_at: string | null;
    drivers: { full_name: string } | null;
    vehicles: { registration_number: string } | null;
  };
  const { data, error, status } = await server()
    .from('booking_assignments')
    .select(
      'assigned_at, ended_at, drivers!booking_assignments_driver_fkey(full_name), ' +
        'vehicles!booking_assignments_vehicle_fkey(registration_number)',
    )
    .eq('booking_id', id)
    .order('assigned_at', { ascending: false })
    .overrideTypes<AssignmentRow[], { merge: false }>();
  check(error, status);
  return (data ?? []).map((row) => ({
    driver: row.drivers?.full_name ?? 'No driver',
    car: row.vehicles?.registration_number ?? null,
    at: new Date(row.assigned_at),
    endedAt: row.ended_at ? new Date(row.ended_at) : null,
  }));
}

// Payments -------------------------------------------------------------------------------------------

type PaymentRow = {
  id: string;
  amount: number;
  method: Payment['method'];
  upi_reference: string | null;
  provider_reference: string | null;
  status: Payment['status'];
  platform_fee: number | null;
  driver_amount: number | null;
  paid_at: string;
  bookings: { booking_number: number } | null;
};
// Customers get the payments of their own bookings, admins all.
export async function loadPayments(
  filter: { bookingId?: string; before?: Date } = {},
): Promise<{ payments: Payment[]; more: boolean }> {
  let query = server()
    .from('payments')
    .select(
      'id, amount, method, upi_reference, provider_reference, status, platform_fee, driver_amount, paid_at, ' +
        'bookings(booking_number)',
    );
  if (filter.bookingId) query = query.eq('booking_id', filter.bookingId);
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
      reference: row.provider_reference ?? row.upi_reference,
      status: row.status,
      fee: row.platform_fee,
      driverAmount: row.driver_amount,
      at: new Date(row.paid_at),
      booking: row.bookings?.booking_number ?? null,
    })),
    more: (data?.length ?? 0) > ADMIN_PAGE,
  };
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
  suppliers: { status: ApplicationStatus } | null;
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
      driver: row.suppliers?.status === 'approved',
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

// Drivers -------------------------------------------------------------------------------------------------

export async function loadAdminDrivers(only: ApplicationStatus): Promise<AdminDriver[]> {
  const rows = await action<
    {
      id: string;
      name: string;
      city: string;
      status: ApplicationStatus;
      phone: string | null;
      blocked: boolean;
      licence: string | null;
      licence_until: string | null;
      vehicle_type_id: string | null;
      registration: string | null;
      model: string | null;
      licence_photo: string | null;
      car_photo: string | null;
      photo: string | null;
      note: string | null;
      since: string;
      trips: number;
      complaints: number;
    }[]
  >('admin_drivers', { only_status: only });
  return rows.map(({ licence_until, vehicle_type_id, licence_photo, car_photo, since, ...row }) => ({
    ...row,
    licenceUntil: licence_until,
    vehicle: vehicle_type_id,
    licencePhoto: licence_photo,
    carPhoto: car_photo,
    since: new Date(since),
  }));
}
// "from" is the status the admin saw, so that two admins do not decide against each other.
export const decideDriver = (id: string, from: ApplicationStatus, to: ApplicationStatus, note: string) =>
  action('decide_driver', { driver: id, from_status: from, to_status: to, note });

// Complaints ------------------------------------------------------------------------------------------------

export async function loadAdminComplaints(
  open: boolean,
  before?: Date,
): Promise<{ items: AdminComplaint[]; more: boolean }> {
  const rows = await action<
    {
      id: string;
      booking_id: string;
      booking_number: number;
      reason: Reason;
      details: string | null;
      status: 'open' | 'closed';
      outcome: Outcome | null;
      answer: string | null;
      created_at: string;
      reporter_id: string;
      reporter_name: string | null;
      reporter_phone: string | null;
      reporter_is_customer: boolean;
      against_id: string;
      against_name: string | null;
      against_phone: string | null;
      against_blocked: boolean;
      against_complaints: number;
      against_warnings: number;
    }[]
  >('admin_complaints', { only_open: open, before: before?.toISOString() ?? null, size: ADMIN_PAGE + 1 });
  return {
    items: rows.slice(0, ADMIN_PAGE).map((row) => ({
      id: row.id,
      bookingId: row.booking_id,
      booking: row.booking_number,
      reason: row.reason,
      details: row.details,
      closed: row.status === 'closed',
      outcome: row.outcome,
      answer: row.answer,
      at: new Date(row.created_at),
      reporterId: row.reporter_id,
      reporter: row.reporter_name,
      reporterPhone: row.reporter_phone,
      byCustomer: row.reporter_is_customer,
      againstId: row.against_id,
      against: row.against_name,
      againstPhone: row.against_phone,
      againstBlocked: row.against_blocked,
      complaints: row.against_complaints,
      warnings: row.against_warnings,
    })),
    more: rows.length > ADMIN_PAGE,
  };
}
export const decideComplaint = (id: string, outcome: Outcome, answer: string) =>
  action('decide_complaint', { complaint_id: id, outcome, answer });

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
