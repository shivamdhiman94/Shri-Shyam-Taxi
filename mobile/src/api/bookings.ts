import { currentAccount } from '../auth/auth';
import { fromIndianTime, hasDriver } from '../data/bookingRules';
import type { Booking, BookingDetails, BookingFilter, BookingForm, BookingStatus, Driver } from '../types';
import { failed } from './account';
import { AppProblem, NO_CONNECTION, server } from './supabase';

type Row = {
  id: string;
  customer_id: string;
  booking_number: number;
  status: BookingStatus;
  trip_type: 'one_way' | 'round_trip';
  vehicle_type_id: string;
  pickup_address: string;
  drop_address: string;
  pickup_at: string;
  return_at: string | null;
  fare_amount: number | null;
  platform_fee: number | null;
  notes: string | null;
};
const COLUMNS =
  'id, customer_id, booking_number, status, trip_type, vehicle_type_id, pickup_address, drop_address, ' +
  'pickup_at, return_at, fare_amount, platform_fee, notes';
export const PAGE = 20;

const toBooking = async (row: Row, offers = 0): Promise<Booking> => ({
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
  fee: row.platform_fee,
  notes: row.notes,
  own: row.customer_id === currentAccount()?.id,
  offers,
  driver: hasDriver(row) ? await loadDriver(row.id) : null,
});

// How many offers each own open booking has. Without an answer, the list still opens.
async function loadOfferCounts(rows: Row[]): Promise<Map<string, number>> {
  if (!rows.some((row) => row.status === 'pending')) return new Map();
  const { data } = await server().rpc('my_offer_counts');
  return new Map(((data ?? []) as { booking_id: string; offers: number }[]).map((one) => [one.booking_id, one.offers]));
}

// Asks for the name and the car only, so the phone number of the driver is not sent to the phone.
async function loadDriver(bookingId: string): Promise<Driver | null | 'unknown'> {
  type Trip = { driver_name: string | null; vehicle_registration: string | null; vehicle_model: string | null };
  const { data, error } = await server()
    .rpc('trip_details', { booking_id: bookingId })
    .select('driver_name, vehicle_registration, vehicle_model')
    .maybeSingle<Trip>();
  if (error) return 'unknown';
  return data?.driver_name
    ? { name: data.driver_name, car: data.vehicle_registration, model: data.vehicle_model }
    : null;
}

// The conditions for one search text: the start of a booking ID, or a part of the pickup or drop location.
function searchFor(text: string): string {
  // In a pattern, "%", "_" and "*" stand for other characters. Here they mean themselves, except "*", which the web
  // API always changes. "_" stands for any single character.
  const pattern = `%${text.replace(/[\\%_]/g, '\\$&').replace(/\*/g, '_')}%`;
  const quoted = `"${pattern.replace(/[\\"]/g, '\\$&')}"`;
  const conditions = [`pickup_address.ilike.${quoted}`, `drop_address.ilike.${quoted}`];
  const digits = /^(?:id:?|#)?\s*(\d{1,10})$/i.exec(text)?.[1];
  if (digits) {
    // "10000" finds 1000001, but also numbers that got longer.
    for (let length = Math.max(7, digits.length); length <= 10; length += 1) {
      const step = 10 ** (length - digits.length);
      const first = Number(digits) * step;
      conditions.push(`and(booking_number.gte.${first},booking_number.lte.${first + step - 1})`);
    }
  }
  return conditions.join(',');
}

type Page = { bookings: Booking[]; more: boolean };

// The bookings the person made, or with "received" those whose customer chose them, the newest first. "before" is the number of
// the last one that is already shown, so nothing is skipped or shown twice when a new booking arrives in between.
// Drivers and admins may read more than their own, so the owner is always named.
export async function loadBookings(
  customerId: string,
  filter: BookingFilter,
  { limit = PAGE, before, received = false }: { limit?: number; before?: number; received?: boolean } = {},
): Promise<Page> {
  let query = server().from('bookings').select(COLUMNS);
  query = received ? query.neq('customer_id', customerId) : query.eq('customer_id', customerId);
  const text = filter.search.trim();
  if (text) query = query.or(searchFor(text));
  if (filter.statuses.length > 0) query = query.in('status', filter.statuses);
  if (filter.trip) query = query.eq('trip_type', filter.trip === 'Round Trip' ? 'round_trip' : 'one_way');
  if (filter.from) query = query.gte('pickup_at', fromIndianTime(filter.from, '00:00').toISOString());
  if (filter.to) {
    const nextDay = new Date(fromIndianTime(filter.to, '00:00').getTime() + 86_400_000);
    query = query.lt('pickup_at', nextDay.toISOString());
  }
  if (before) query = query.lt('booking_number', before);
  // One more than shown tells whether there are others.
  const { data, error, status } = await query
    .order('booking_number', { ascending: false })
    .limit(limit + 1)
    .overrideTypes<Row[], { merge: false }>();
  if (error) throw failed(status);
  const rows = data.slice(0, limit);
  const offers = received ? new Map<string, number>() : await loadOfferCounts(rows);
  return {
    bookings: await Promise.all(rows.map((row) => toBooking(row, offers.get(row.id)))),
    more: data.length > limit,
  };
}

// One booking with its history, or nothing when the person may not see it.
export async function loadBooking(bookingId: string): Promise<BookingDetails | null> {
  type Step = { status: BookingStatus; fare_amount: number | null; note: string | null; created_at: string };
  const [booking, history] = await Promise.all([
    server().from('bookings').select(COLUMNS).eq('id', bookingId).maybeSingle<Row>(),
    server()
      .from('booking_status_history')
      .select('status, fare_amount, note, created_at')
      .eq('booking_id', bookingId)
      .order('id')
      .overrideTypes<Step[], { merge: false }>(),
  ]);
  if (booking.error) throw failed(booking.status);
  if (history.error) throw failed(history.status);
  if (!booking.data) return null;
  return {
    ...(await toBooking(booking.data)),
    history: history.data.map((step) => ({
      status: step.status,
      fare: step.fare_amount,
      note: step.note,
      at: new Date(step.created_at),
    })),
  };
}

// The database decides whether the booking can still be cancelled, and asks for a reason.
export async function cancelBooking(bookingId: string, reason: string): Promise<void> {
  const { error, status } = await server().rpc('cancel_booking', { booking_id: bookingId, reason: reason.trim() });
  if (error?.code === 'PT404') throw new AppProblem('This booking can no longer be cancelled.');
  if (error?.code === 'PT400') throw new AppProblem('Please enter a reason.');
  if (error) throw failed(status);
}

// Every form gets one id, which is sent again with each retry. The database saves only one booking for it. The id
// stays until the app knows the booking, so it also covers a form that was changed after an answer got lost.
let request: { customerId: string; id: string } | null = null;

// Only has to be different from the other ids of the same customer. It is not a secret.
const newRequestId = () =>
  'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => Math.floor(Math.random() * 16).toString(16));

const isSame = (saved: Row, sent: Omit<Row, 'id' | 'customer_id' | 'booking_number' | 'status' | 'fare_amount' | 'platform_fee'>) => {
  const moment = (text: string | null) => (text ? new Date(text).getTime() : null);
  return (
    saved.trip_type === sent.trip_type &&
    saved.vehicle_type_id === sent.vehicle_type_id &&
    saved.pickup_address === sent.pickup_address &&
    saved.drop_address === sent.drop_address &&
    moment(saved.pickup_at) === moment(sent.pickup_at) &&
    moment(saved.return_at) === moment(sent.return_at) &&
    saved.notes === sent.notes
  );
};

// Posts a booking and answers its number. The database sets the owner, the status and the number, and refuses a fare.
export async function postBooking(customerId: string, form: BookingForm): Promise<number> {
  const round = form.trip === 'Round Trip';
  const row = {
    trip_type: round ? ('round_trip' as const) : ('one_way' as const),
    vehicle_type_id: form.vehicle,
    pickup_address: form.pickup.trim(),
    drop_address: form.drop.trim(),
    pickup_at: fromIndianTime(form.date, form.time).toISOString(),
    return_at: round ? fromIndianTime(form.returnDate, form.returnTime).toISOString() : null,
    notes: form.notes.trim() || null,
  };
  if (request?.customerId !== customerId) request = { customerId, id: newRequestId() };
  const { id } = request;
  const done = () => {
    if (request?.id === id) request = null;
  };

  const { data, error, status } = await server()
    .from('bookings')
    .insert({ ...row, request_id: id })
    .select('booking_number')
    .single();
  if (!error) {
    done();
    return data.booking_number;
  }

  if (error.code === '23505') {
    // An earlier try arrived.
    const saved = await server()
      .from('bookings')
      .select(COLUMNS)
      .eq('customer_id', customerId)
      .eq('request_id', id)
      .single<Row>();
    if (saved.error) throw failed(saved.status);
    done();
    const { booking_number } = saved.data;
    if (isSame(saved.data, row)) return booking_number;
    throw new AppProblem(
      `Your earlier booking was already posted with the ID ${booking_number}. ` +
        'Post again only if you need a second one.',
    );
  }
  // Too many open bookings, or an unpaid trip.
  if (error.code === 'PT409') throw new AppProblem(`${error.message}.`);
  if (error.code === '42501') throw new AppProblem('The booking was not accepted. Please check the details.');
  // Without an answer, or with an error of the server itself, nobody knows whether it was saved. Trying again is safe.
  throw status === 0 || status >= 500 ? new AppProblem(NO_CONNECTION) : failed(status);
}
