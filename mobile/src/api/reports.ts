import type { Report } from '../types';
import { action } from './action';

export type Period = 'day' | 'week' | 'month';
export const loadReport = (from: string, to: string, period: Period) =>
  action<Report>('admin_report', { from_date: from, to_date: to, period });

export type ExportRow = {
  booking_number: number;
  posted_at: string;
  status: string;
  trip_type: string;
  vehicle: string;
  pickup_address: string;
  drop_address: string;
  pickup_at: string;
  return_at: string | null;
  supplier: string | null;
  driver: string | null;
  fare: number | null;
  received_cash: number;
  received_upi: number;
};
// The server answers at most 1000 lines at once.
export async function loadExport(from: string, to: string): Promise<ExportRow[]> {
  return action<ExportRow[]>('export_bookings', { from_date: from, to_date: to });
}
