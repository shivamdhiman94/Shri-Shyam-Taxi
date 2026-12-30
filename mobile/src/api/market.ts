import type { Complaint, DriverAccount, DriverForm, Offer, OpenBooking, Reason, Rules } from '../types';
import { action, check } from './action';
import { choosePicture, uploadPicture } from './files';
import { server } from './supabase';

export const loadRules = () => action<Rules>('app_rules');

// Offers ---------------------------------------------------------------------------------------------

type OpenRow = {
  id: string;
  booking_number: number;
  trip_type: 'one_way' | 'round_trip';
  vehicle_type_id: string;
  pickup_address: string;
  drop_address: string;
  pickup_at: string;
  return_at: string | null;
  notes: string | null;
  offers: number;
  my_price: number | null;
  my_note: string | null;
  my_offer: 'open' | 'withdrawn' | null;
};
const toOpen = (row: OpenRow): OpenBooking => ({
  id: row.id,
  number: row.booking_number,
  trip: row.trip_type === 'round_trip' ? 'Round Trip' : 'One Way',
  vehicle: row.vehicle_type_id,
  from: row.pickup_address,
  to: row.drop_address,
  pickupAt: new Date(row.pickup_at),
  returnAt: row.return_at ? new Date(row.return_at) : null,
  notes: row.notes,
  offers: row.offers,
  myPrice: row.my_offer === 'open' ? row.my_price : null,
  myNote: row.my_offer === 'open' ? row.my_note : null,
});

// The bookings a driver can offer a price for, the newest first. "mine" are those with an own offer.
const OPEN = 20;
export async function loadOpenBookings(
  search: string,
  mine: boolean,
  before?: number,
): Promise<{ items: OpenBooking[]; more: boolean }> {
  const rows = await action<OpenRow[]>('open_bookings', { search, mine, before: before ?? null, size: OPEN + 1 });
  return { items: rows.slice(0, OPEN).map(toOpen), more: rows.length > OPEN };
}
export async function loadOpenBooking(id: string): Promise<OpenBooking | null> {
  const [row] = await action<OpenRow[]>('open_bookings', { booking_id: id });
  return row ? toOpen(row) : null;
}
export const makeOffer = (bookingId: string, price: number, note: string) =>
  action('make_offer', { booking_id: bookingId, price, note });
export const withdrawOffer = (bookingId: string) => action('withdraw_offer', { booking_id: bookingId });

// The offers for an own booking, the cheapest first.
export async function loadOffers(bookingId: string): Promise<Offer[]> {
  const rows = await action<
    {
      id: string;
      driver_name: string;
      driver_photo: string | null;
      vehicle_type_id: string;
      vehicle_model: string | null;
      price: number;
      note: string | null;
      trips: number;
    }[]
  >('booking_offers', { booking_id: bookingId });
  return rows.map((row) => ({
    id: row.id,
    driver: row.driver_name,
    photo: row.driver_photo,
    vehicle: row.vehicle_type_id,
    model: row.vehicle_model,
    price: row.price,
    note: row.note,
    trips: row.trips,
  }));
}
// With the price that the customer saw. The server refuses it when the driver changed the price meanwhile.
export const chooseOffer = (offer: Offer) => action('choose_offer', { offer_id: offer.id, price: offer.price });

// Pays without money. The server allows it only in test projects.
export const payTest = (bookingId: string) => action('pay_test', { booking_id: bookingId });

// Complaints -----------------------------------------------------------------------------------------

export const reportProblem = (bookingId: string, reason: Reason, details: string) =>
  action('report_problem', { booking_id: bookingId, reason, details });

// The own ones about a booking, the newest first. Nobody sees what the other side wrote.
export async function loadComplaints(bookingId: string, me: string): Promise<Complaint[]> {
  type Row = {
    id: string;
    reason: Reason;
    details: string | null;
    status: 'open' | 'closed';
    answer: string | null;
    created_at: string;
  };
  const { data, error, status } = await server()
    .from('complaints')
    .select('id, reason, details, status, answer, created_at')
    .eq('booking_id', bookingId)
    .eq('reporter_id', me)
    .order('created_at', { ascending: false })
    .overrideTypes<Row[], { merge: false }>();
  check(error, status);
  return (data ?? []).map((row) => ({
    id: row.id,
    reason: row.reason,
    details: row.details,
    closed: row.status === 'closed',
    answer: row.answer,
    at: new Date(row.created_at),
  }));
}

// The own driver account ------------------------------------------------------------------------------

// Nothing for a person who has not applied, or whose record is from before the marketplace.
export async function loadDriverAccount(me: string): Promise<DriverAccount | null> {
  type Row = {
    business_name: string;
    city: string;
    licence_photo: string | null;
    car_photo: string | null;
    drivers: {
      id: string;
      profile_id: string | null;
      license_number: string | null;
      license_expires_on: string | null;
      photo_path: string | null;
      is_active: boolean;
    }[];
    vehicles: { vehicle_type_id: string; registration_number: string; model: string | null; is_active: boolean }[];
  };
  const { data, error, status } = await server()
    .from('suppliers')
    .select(
      'business_name, city, licence_photo, car_photo, ' +
        'drivers(id, profile_id, license_number, license_expires_on, photo_path, is_active), ' +
        'vehicles(vehicle_type_id, registration_number, model, is_active)',
    )
    .eq('id', me)
    .maybeSingle<Row>();
  check(error, status);
  const driver = data?.drivers.find((one) => one.is_active && one.profile_id === me);
  const car = data?.vehicles.find((one) => one.is_active);
  if (!data || !driver || !car) return null;
  return {
    driverId: driver.id,
    name: data.business_name,
    city: data.city,
    licence: driver.license_number ?? '',
    licenceUntil: driver.license_expires_on ?? '',
    vehicle: car.vehicle_type_id,
    registration: car.registration_number,
    model: car.model,
    licencePhoto: data.licence_photo,
    carPhoto: data.car_photo,
    photo: driver.photo_path,
  };
}

// Sends the application, or a new licence or car. An admin looks at it each time.
export const applyAsDriver = (form: DriverForm, licencePhoto: string, carPhoto: string) =>
  action('apply_as_driver', {
    name: form.name.trim(),
    city: form.city.trim(),
    licence: form.licence.trim(),
    licence_until: form.licenceUntil,
    vehicle_type: form.vehicle,
    registration: form.registration,
    model: form.model.trim(),
    licence_photo: licencePhoto,
    car_photo: carPhoto,
  });

// The picture that customers see beside an offer. Answers false when the person chose none.
export async function changeMyPhoto(me: string, driverId: string): Promise<boolean> {
  const picture = await choosePicture(true);
  if (!picture) return false;
  await action('set_my_photo', { path: await uploadPicture('driver-photos', `${me}/${driverId}`, picture) });
  return true;
}
