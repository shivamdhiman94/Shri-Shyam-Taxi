import type { Contacts, Dashboard, Earning, Position, Progress, Step } from '../types';
import { action, check } from './action';
import { server } from './supabase';

const time = (text: string | null) => (text ? new Date(text) : null);

export const loadMyDashboard = () => action<Dashboard>('my_dashboard');
export const setAvailable = (available: boolean) => action('set_my_availability', { available });

// Phone numbers come only from the choice of the driver until the trip is paid.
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
      driver_photo: string | null;
      accepted_at: string | null;
      arriving_at: string | null;
      arrived_at: string | null;
    }[]
  >('trip_progress', { booking_id: bookingId });
  return row
    ? {
        driverPhoto: row.driver_photo,
        acceptedAt: time(row.accepted_at),
        arrivingAt: time(row.arriving_at),
        arrivedAt: time(row.arrived_at),
      }
    : null;
}

export async function takeStep(bookingId: string, step: Step): Promise<void> {
  if (step === 'start') return action('start_trip', { booking_id: bookingId });
  if (step === 'end') return action('end_trip', { booking_id: bookingId });
  return action('advance_trip', { booking_id: bookingId, step });
}

// The customer sees the reason, and other drivers can offer a price again.
export const giveBack = (bookingId: string, reason: string) =>
  action('give_back_trip', { booking_id: bookingId, reason });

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
    { booking_number: number; paid_at: string; fare: number; platform_fee: number; driver_amount: number }[]
  >('my_earnings', { from_date: from, to_date: to });
  return rows.map((row) => ({
    number: row.booking_number,
    paidAt: new Date(row.paid_at),
    fare: row.fare,
    fee: row.platform_fee,
    amount: row.driver_amount,
  }));
}
