import type { ExportRow } from '../api/reports';
import type { BookingStatus, Report } from '../types';
import { dateText, rupees, statusLabel, toIndianTime } from './bookingRules';

// The text of the files an admin can export. Nothing here asks the server or the phone.

// A spreadsheet runs a text that starts with one of these as a formula. An apostrophe in front stops that.
const safe = (text: string) => (/^[=+\-@\t\r]/.test(text) ? `'${text}` : text);
const cell = (value: string | number | null) => {
  if (typeof value === 'number') return String(value);
  return `"${safe(value ?? '').replace(/"/g, '""')}"`;
};
const moment = (text: string | null) => {
  if (!text) return '';
  const { date, time } = toIndianTime(new Date(text));
  return `${date} ${time}`;
};
const tripText = (trip: string) => (trip === 'round_trip' ? 'Round Trip' : 'One Way');

const HEAD = [
  'Booking ID', 'Posted', 'Status', 'Trip Type', 'Vehicle', 'Pickup Location', 'Drop Location', 'Pickup', 'Return',
  'Supplier', 'Driver', 'Fare', 'Received Cash', 'Received UPI',
];
export function csvOf(rows: ExportRow[]): string {
  const lines = rows.map((row) =>
    [
      row.booking_number,
      moment(row.posted_at),
      statusLabel[row.status as BookingStatus],
      tripText(row.trip_type),
      row.vehicle,
      row.pickup_address,
      row.drop_address,
      moment(row.pickup_at),
      moment(row.return_at),
      row.supplier,
      row.driver,
      row.fare ?? '',
      row.received_cash,
      row.received_upi,
    ]
      .map(cell)
      .join(','),
  );
  // The mark at the start lets Excel read Hindi and "₹" correctly.
  return `\uFEFF${[HEAD.map(cell).join(','), ...lines].join('\r\n')}\r\n`;
}

const html = (value: string | number) =>
  String(value).replace(/[&<>"']/g, (sign) => `&#${sign.charCodeAt(0)};`);
const table = (head: string[], rows: (string | number)[][]) =>
  rows.length === 0
    ? '<p>Nothing in this time.</p>'
    : `<table><tr>${head.map((one) => `<th>${html(one)}</th>`).join('')}</tr>${rows
        .map((row) => `<tr>${row.map((one) => `<td>${html(one)}</td>`).join('')}</tr>`)
        .join('')}</table>`;

export function reportPage(report: Report, from: string, to: string, madeAt = new Date()): string {
  const { date, time } = toIndianTime(madeAt);
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
    body { font-family: sans-serif; color: #0F1A4B; margin: 32px; font-size: 12px; }
    h1 { font-size: 20px; margin-bottom: 4px; } h2 { font-size: 15px; margin: 22px 0 8px; }
    table { width: 100%; border-collapse: collapse; } tr { page-break-inside: avoid; }
    th, td { text-align: left; padding: 5px 7px; border-bottom: 1px solid #DDD8D5; } th { background: #FDF1E6; }
  </style></head><body>
  <h1>Shri Shyam Taxi: Report</h1>
  <p>${html(dateText(from))} to ${html(dateText(to))}. Made on ${html(dateText(date))} at ${html(time)}.</p>
  <h2>Bookings posted</h2>
  ${table(
    ['Status', 'Bookings'],
    [
      ...Object.entries(statusLabel).map(([status, label]) => [label, report.statuses[status as BookingStatus]]),
      ['All', report.posted],
    ],
  )}
  <h2>Trips</h2>
  ${table(['', 'Number'], [
    ['One Way', report.trips.one_way],
    ['Round Trip', report.trips.round_trip],
    ['Completed in this time', report.completed],
    ['Cancelled in this time', report.cancelled],
  ])}
  <h2>Money</h2>
  <p>A fare is what a trip costs. Only recorded payments count as received.</p>
  ${table(['', 'Amount'], [
    ['Fares of bookings posted', rupees(report.fares_recorded)],
    ['Fares of completed trips', rupees(report.completed_fares)],
    ['Received in cash', rupees(report.received_cash)],
    ['Received by UPI', rupees(report.received_upi)],
    ['Received, all', rupees(report.received)],
    ['Refunded', rupees(report.refunded)],
    [`Not paid yet, completed trips (${report.unpaid_trips})`, rupees(report.unpaid)],
  ])}
  <h2>Vehicles asked for</h2>
  ${table(['Vehicle', 'Bookings'], report.vehicles.map((one) => [one.name, one.bookings]))}
  <h2>Suppliers</h2>
  ${table(
    ['Supplier', 'Completed', 'Cancelled', 'Fares', 'Recorded as paid'],
    report.suppliers.map((one) => [
      one.name, one.completed, one.cancelled, rupees(one.fares), rupees(one.received),
    ]),
  )}
  <h2>Drivers</h2>
  ${table(
    ['Driver', 'Supplier', 'Completed', 'Cancelled'],
    report.drivers.map((one) => [one.name, one.supplier, one.completed, one.cancelled]),
  )}
  </body></html>`;
}
