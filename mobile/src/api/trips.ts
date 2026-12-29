import type { Contacts, CrewChoice, Dashboard, Earning, Position, Progress, Step } from '../types';
import { action, check } from './action';
import { server } from './supabase';

const time = (text: string | null) => (text ? new Date(text) : null);

export const loadMyDashboard = () => action<Dashboard>('my_dashboard');
export const setAvailable = (available: boolean) => action('set_my_availability', { available });

// Phone numbers come only while the booking is assigned or on trip.
export async function loadContacts(bookingId: string): Promise<Contacts | null> {
  const [row] = await action<
    {
      customer_name: string | null;
      customer_phone: string | null;
      driver_name: string | null;
      driver_phone: string | null;
      vehicle_registration: string | null;
      vehicle_model: string | null;
      amount_due: number | null;
    }[]
  >('trip_details', { booking_id: bookingId });
  return row
    ? {
        customerName: row.customer_name,
        customerPhone: row.customer_phone,
        driverName: row.driver_name,
        driverPhone: row.driver_phone,
        car: row.vehicle_registration,
        model: row.vehicle_model,
        due: row.amount_due,
      }
    : null;
}

export async function loadProgress(bookingId: string): Promise<Progress | null> {
  const [row] = await action<
    {
      supplier_name: string;
      driver_photo: string | null;
      accepted_at: string | null;
      arriving_at: string | null;
      arrived_at: string | null;
    }[]
  >('trip_progress', { booking_id: bookingId });
  return row
    ? {
        supplierName: row.supplier_name,
        driverPhoto: row.driver_photo,
        acceptedAt: time(row.accepted_at),
        arrivingAt: time(row.arriving_at),
        arrivedAt: time(row.arrived_at),
      }
    : null;
}

export async function takeStep(bookingId: string, step: Step): Promise<void> {
  if (step === 'start') return action('start_trip', { booking_id: bookingId });
  if (step === 'complete') return action('complete_trip', { booking_id: bookingId });
  return action('advance_trip', { booking_id: bookingId, step });
}

// "supplierId" is only for admins. Suppliers always get their own drivers and vehicles.
export async function loadCrew(bookingId: string, supplierId?: string): Promise<CrewChoice[]> {
  const rows = await action<
    {
      kind: 'driver' | 'vehicle';
      id: string;
      name: string;
      vehicle_type_id: string | null;
      usual_vehicle_id: string | null;
      problem: string | null;
    }[]
  >('crew_for', { booking_id: bookingId, supplier_id: supplierId ?? null });
  return rows.map((row) => ({
    kind: row.kind,
    id: row.id,
    name: row.name,
    vehicle: row.vehicle_type_id,
    usualVehicleId: row.usual_vehicle_id,
    problem: row.problem,
  }));
}

export const setCrew = (bookingId: string, driverId: string, vehicleId: string) =>
  action('set_trip_crew', { booking_id: bookingId, driver_id: driverId, vehicle_id: vehicleId });

// Where the driver was last, or nothing while no position is shared.
export async function loadPosition(bookingId: string): Promise<Position | null> {
  const { data, error, status } = await server()
    .from('trip_locations')
    .select('latitude, longitude, accuracy_meters, recorded_at')
    .eq('booking_id', bookingId)
    .maybeSingle<{ latitude: number; longitude: number; accuracy_meters: number | null; recorded_at: string }>();
  check(error, status);
  return data
    ? {
        latitude: data.latitude,
        longitude: data.longitude,
        accuracy: data.accuracy_meters,
        at: new Date(data.recorded_at),
      }
    : null;
}

// Answers whether the server still wants positions of this trip.
export const sendPosition = (bookingId: string, position: Position) =>
  action<boolean>('share_location', {
    booking_id: bookingId,
    latitude: position.latitude,
    longitude: position.longitude,
    accuracy: position.accuracy,
    recorded_at: position.at.toISOString(),
  });

// The trip of the signed-in driver for which the customer may see the position now.
export async function loadRunningTrip(): Promise<string | null> {
  const { data, error, status } = await server()
    .from('booking_assignments')
    .select('booking_id, bookings!inner(status)')
    .is('ended_at', null)
    .not('arriving_at', 'is', null)
    .in('bookings.status', ['assigned', 'on_trip'])
    .order('arriving_at', { ascending: false })
    .limit(1)
    .overrideTypes<{ booking_id: string }[], { merge: false }>();
  check(error, status);
  return data?.[0]?.booking_id ?? null;
}

export async function loadEarnings(from: string, to: string): Promise<Earning[]> {
  const rows = await action<
    { booking_number: number; completed_at: string; driver_name: string | null; fare: number; received: number }[]
  >('my_earnings', { from_date: from, to_date: to });
  return rows.map((row) => ({
    number: row.booking_number,
    completedAt: new Date(row.completed_at),
    driver: row.driver_name,
    fare: row.fare,
    received: row.received,
  }));
}

export type DriverInvite = { driver_id: string; supplier_name: string };
export const loadInvites = () => action<DriverInvite[]>('my_driver_invites');
export const acceptInvite = (driverId: string) => action('accept_driver_invite', { driver_id: driverId });
