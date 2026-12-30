import { C } from '../theme/colors';
import type { Booking, BookingFilter, BookingForm, BookingStatus, Reason } from '../types';

export const emptyForm: BookingForm = {
  trip: 'One Way',
  vehicle: '',
  pickup: '',
  drop: '',
  date: '',
  time: '',
  returnDate: '',
  returnTime: '',
  notes: '',
};

export const statusLabel: Record<BookingStatus, string> = {
  pending: 'Open',
  confirmed: 'Confirmed',
  assigned: 'Driver Chosen',
  on_trip: 'On Trip',
  payment_due: 'Payment Due',
  completed: 'Completed',
  cancelled: 'Cancelled',
  expired: 'Expired',
};
export const allStatuses = (Object.keys(statusLabel) as BookingStatus[]).filter((status) => status !== 'confirmed');
type WithStatus = Pick<Booking, 'status'>;
export const isActive = ({ status }: WithStatus) =>
  ['pending', 'assigned', 'on_trip', 'payment_due'].includes(status);
// Customer and driver know each other, with name and number.
export const hasDriver = ({ status }: WithStatus) => ['assigned', 'on_trip', 'payment_due'].includes(status);
const colors: Record<BookingStatus, string> = {
  pending: C.gold,
  confirmed: C.blue,
  assigned: C.teal,
  on_trip: C.teal,
  payment_due: C.coral,
  completed: C.muted,
  cancelled: C.coral,
  expired: C.coral,
};
export const statusColor = ({ status }: WithStatus) => colors[status];
// An unpaid trip, or the one that is running, or else the one that starts next.
export function nextTrip<T extends Pick<Booking, 'status' | 'pickupAt'>>(bookings: T[]): T | null {
  const first = (status: BookingStatus) => (status === 'payment_due' ? 0 : status === 'on_trip' ? 1 : 2);
  const [trip] = bookings
    .filter(isActive)
    .sort(
      (one, two) => first(one.status) - first(two.status) || one.pickupAt.getTime() - two.pickupAt.getTime(),
    );
  return trip ?? null;
}
// Only decides whether the button is shown. The database decides whether it works.
export const canCancel = ({ status }: Booking) => ['pending', 'assigned'].includes(status);

export const noFilter: BookingFilter = { search: '', statuses: [], trip: null, from: '', to: '' };
export const isFiltered = (f: BookingFilter) => Boolean(f.statuses.length > 0 || f.trip || f.from || f.to);
export const statusGroups: { label: string; statuses: BookingStatus[] }[] = [
  { label: 'All', statuses: [] },
  { label: 'Open', statuses: ['pending'] },
  { label: 'Upcoming', statuses: ['assigned', 'on_trip', 'payment_due'] },
  { label: 'Past', statuses: ['completed', 'expired'] },
  { label: 'Cancelled', statuses: ['cancelled'] },
];

// Every date and time in the app is Indian time, also on a phone that is set to another country. India is always
// 5 hours 30 minutes ahead of UTC. A date is written as "2026-12-31" and a time as "18:05".
const AHEAD = 330 * 60_000;
export const fromIndianTime = (date: string, time: string) => new Date(`${date}T${time}:00+05:30`);
export function toIndianTime(moment: Date) {
  const text = new Date(moment.getTime() + AHEAD).toISOString();
  return { date: text.slice(0, 10), time: text.slice(11, 16) };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// "Dec 31, 2026"
export function dateText(date: string) {
  const [year, month, day] = date.split('-').map(Number);
  return `${MONTHS[month - 1]} ${day}, ${year}`;
}
// "31" and "Dec"
export function bigDate(date: string) {
  const [, month, day] = date.split('-').map(Number);
  return { day: String(day), month: MONTHS[month - 1] };
}
// "06:05 PM"
export function timeText(time: string) {
  const [hours, minutes] = time.split(':');
  return `${String(Number(hours) % 12 || 12).padStart(2, '0')}:${minutes} ${Number(hours) < 12 ? 'AM' : 'PM'}`;
}
export function dayText(date: string, now = new Date()) {
  const dayFromNow = (days: number) => toIndianTime(new Date(now.getTime() + days * 86_400_000)).date;
  if (date === dayFromNow(0)) return 'Today';
  if (date === dayFromNow(1)) return 'Tomorrow';
  if (date === dayFromNow(-1)) return 'Yesterday';
  return dateText(date);
}

// "Tomorrow @ 06:05 PM"
export function momentText(moment: Date) {
  const { date, time } = toIndianTime(moment);
  return `${dayText(date)} @ ${timeText(time)}`;
}

// "2:39 PM" for today, otherwise the day. For lists where little space is left.
export function shortMoment(moment: Date) {
  const { date, time } = toIndianTime(moment);
  return dayText(date) === 'Today' ? timeText(time) : dayText(date);
}
// "2 min ago"
export function agoText(moment: Date, now = new Date()) {
  const seconds = Math.max(0, Math.round((now.getTime() - moment.getTime()) / 1000));
  if (seconds < 60) return 'just now';
  return seconds < 3600 ? `${Math.floor(seconds / 60)} min ago` : momentText(moment);
}

// Why someone complains about a trip. The same words as in the database.
export const reasonLabel: Record<Reason, string> = {
  behaviour: 'Bad behaviour',
  unsafe: 'Felt unsafe',
  late: 'Late or did not come',
  price: 'Asked for more money',
  payment: 'Payment problem',
  other: 'Something else',
};

// "₹1,25,000"
export function rupees(amount: number) {
  const [whole, paise] = amount.toFixed(2).split('.');
  return `₹${whole.replace(/\B(?=(\d{2})*\d{3}$)/g, ',')}${paise === '00' ? '' : `.${paise}`}`;
}

export function oneYearFrom(now: Date) {
  const end = new Date(now);
  end.setUTCFullYear(end.getUTCFullYear() + 1);
  return end;
}

// The day some days ago, as "2026-12-31".
export const daysAgo = (days: number, now = new Date()) =>
  toIndianTime(new Date(now.getTime() - days * 86_400_000)).date;

// Keeps a long address from filling the whole card.
export const shortPlace = (text: string) => (text.length > 60 ? `${text.slice(0, 59).trimEnd()}…` : text);

const place = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();

// What is missing or wrong in the form, or nothing. The database checks the same, except for the same place twice
// and the limit of one year.
export function problemWith(form: BookingForm, now = new Date()): { title: string; text: string } | null {
  const problem = (title: string, text: string) => ({ title, text });
  if (!form.vehicle) return problem('Select Vehicle Type', 'Please choose a vehicle first.');
  for (const [name, text] of [['pickup', form.pickup], ['drop', form.drop]]) {
    const { length } = text.trim();
    if (length < 2) return problem(`Enter ${name} location`, `Please enter the ${name} location.`);
    if (length > 300) return problem(`Shorten ${name} location`, 'Please use 300 characters at most.');
  }
  if (place(form.pickup) === place(form.drop)) {
    return problem('Same location', 'Pickup and drop location must be different.');
  }
  if (!form.date) return problem('Select Date', 'Please choose the pickup date.');
  if (!form.time) return problem('Select Time', 'Please choose the pickup time.');
  const pickupAt = fromIndianTime(form.date, form.time);
  if (pickupAt <= now) return problem('Pickup time has passed', 'Please choose a later pickup time.');
  if (pickupAt > oneYearFrom(now)) {
    return problem('Pickup is too far ahead', 'You can book up to one year ahead.');
  }
  if (form.trip === 'Round Trip') {
    if (!form.returnDate) return problem('Select Return Date', 'Please choose the return date.');
    if (!form.returnTime) return problem('Select Return Time', 'Please choose the return time.');
    if (fromIndianTime(form.returnDate, form.returnTime) <= pickupAt) {
      return problem('Check return time', 'The return must be after the pickup.');
    }
  }
  if (form.notes.trim().length > 500) return problem('Shorten notes', 'Please use 500 characters at most.');
  return null;
}
