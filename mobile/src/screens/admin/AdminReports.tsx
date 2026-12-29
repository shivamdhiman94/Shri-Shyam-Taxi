import { useState, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { loadExport, loadReport, type Period } from '../../api/reports';
import { AppProblem } from '../../api/supabase';
import { Chip } from '../../components/BookingFilters';
import { Button } from '../../components/Button';
import { Header } from '../../components/Header';
import { Notice } from '../../components/Notice';
import { isGoodRange, RangeChooser, rangeOf } from '../../components/RangeChooser';
import { useBack } from '../../components/useBack';
import { allStatuses, dateText, rupees, statusLabel } from '../../data/bookingRules';
import { csvOf, reportPage } from '../../data/reportFiles';
import { shareCsv, sharePdf } from '../../data/shareFile';
import { useAction } from '../../data/useAction';
import { useLoad } from '../../data/useLoad';
import { C, F } from '../../theme/colors';
import { styles } from '../../theme/styles';
import type { Report } from '../../types';

const periods: { period: Period; label: string }[] = [
  { period: 'day', label: 'Daily' },
  { period: 'week', label: 'Weekly' },
  { period: 'month', label: 'Monthly' },
];

export function AdminReports({ onBack }: { onBack: () => void }) {
  useBack(onBack);
  const [range, setRange] = useState(() => rangeOf('Last 7 days'));
  const [period, setPeriod] = useState<Period>('day');
  const good = isGoodRange(range);
  const report = useLoad(
    async () => (good ? loadReport(range.from, range.to, period) : null),
    `${range.from} ${range.to} ${period}`,
  );
  const { busy, run } = useAction();
  const name = `shri-shyam-taxi-${range.from}-to-${range.to}`;

  // Both ask the server for the export, which checks the admin again and writes it to the activity log.
  const exportCsv = () =>
    void run('Not exported', async () => {
      const rows = await loadExport(range.from, range.to);
      if (rows.length >= 1000) throw new AppProblem('These are too many bookings for one file. Choose fewer days.');
      await shareCsv(`${name}.csv`, csvOf(rows));
    });
  const exportPdf = () =>
    void run('Not exported', async () => {
      await loadExport(range.from, range.to);
      const now = await loadReport(range.from, range.to, period);
      await sharePdf(`${name}.pdf`, reportPage(now, range.from, range.to));
    });

  return (
    <>
      <Header title="Reports" onBack={onBack} />
      <RangeChooser range={range} onChange={setRange} />
      {!good ? (
        <Text style={[styles.muted, { marginTop: 24, textAlign: 'center' }]}>
          Please choose two dates. "To" must not be before "From".
        </Text>
      ) : (
        <Notice problem={report.problem} loading={!report.data} onRetry={() => void report.again()} />
      )}
      {good && report.data && (
        <>
          <Numbers report={report.data} period={period} setPeriod={setPeriod} />
          <Button title={busy ? 'Please wait...' : 'Export Bookings (CSV)'} onPress={exportCsv} />
          <Button title={busy ? 'Please wait...' : 'Export Report (PDF)'} onPress={exportPdf} />
          <Text style={[styles.muted, { marginTop: 10, textAlign: 'center' }]}>
            Files hold no names or numbers of customers.
          </Text>
        </>
      )}
    </>
  );
}

type NumbersProps = { report: Report; period: Period; setPeriod: (period: Period) => void };
function Numbers({ report, period, setPeriod }: NumbersProps) {
  const statuses = allStatuses.map((status) => ({ name: statusLabel[status], value: report.statuses[status] }));
  return (
    <>
      <Card title={`Bookings posted: ${report.posted}`}>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          {periods.map((one) => (
            <Chip key={one.period} label={one.label} on={period === one.period} onPress={() => setPeriod(one.period)} />
          ))}
        </View>
        <Bars
          rows={report.periods.map(({ start, bookings }) => ({ name: startText(start, period), value: bookings }))}
        />
      </Card>
      <Card title="Status of these bookings">
        <Bars rows={statuses} />
      </Card>
      <Card title="Trip type">
        <Bars
          rows={[
            { name: 'One Way', value: report.trips.one_way },
            { name: 'Round Trip', value: report.trips.round_trip },
          ]}
        />
      </Card>
      <Card title="Vehicles asked for">
        <Bars rows={report.vehicles.map(({ name, bookings }) => ({ name, value: bookings }))} />
      </Card>
      <Card title="Money">
        <Text style={[styles.muted, { marginTop: 4 }]}>
          A fare is what a trip costs. Only recorded payments count as received.
        </Text>
        <Row label="Fares of bookings posted" value={rupees(report.fares_recorded)} />
        <Row label={`Fares of completed trips (${report.completed})`} value={rupees(report.completed_fares)} />
        <Row label="Received in cash" value={rupees(report.received_cash)} />
        <Row label="Received by UPI" value={rupees(report.received_upi)} />
        <Row label="Received, all" value={rupees(report.received)} strong />
        <Row label="Refunded" value={rupees(report.refunded)} />
        <Row label={`Not paid yet, completed trips (${report.unpaid_trips})`} value={rupees(report.unpaid)} />
      </Card>
      <Card title="Trips that ended">
        <Row label="Completed" value={String(report.completed)} />
        <Row label="Cancelled" value={String(report.cancelled)} />
      </Card>
      <Card title="Suppliers">
        {report.suppliers.length === 0 && <Text style={styles.muted}>Nothing in this time</Text>}
        {report.suppliers.map((one, i) => (
          <View key={i} style={[s.person, i > 0 && s.line]}>
            <Text style={s.name}>{one.name}</Text>
            <Text style={styles.muted}>
              {one.completed} completed, {one.cancelled} cancelled
            </Text>
            <Text style={styles.muted}>
              Fares {rupees(one.fares)}, recorded as paid {rupees(one.received)}
            </Text>
          </View>
        ))}
      </Card>
      <Card title="Drivers">
        {report.drivers.length === 0 && <Text style={styles.muted}>Nothing in this time</Text>}
        {report.drivers.map((one, i) => (
          <View key={i} style={[s.person, i > 0 && s.line]}>
            <Text style={s.name}>{one.name}</Text>
            <Text style={styles.muted}>{one.supplier}</Text>
            <Text style={styles.muted}>
              {one.completed} completed, {one.cancelled} cancelled
            </Text>
          </View>
        ))}
      </Card>
    </>
  );
}

function startText(start: string, period: Period) {
  const text = dateText(start);
  if (period === 'month') return `${text.slice(0, 3)} ${text.slice(-4)}`;
  return period === 'week' ? `From ${text.slice(0, -6)}` : text.slice(0, -6);
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={[styles.card, s.card]}>
      <Text style={s.title}>{title}</Text>
      {children}
    </View>
  );
}

// The length shows the share of the largest number. The number itself always stands beside it.
function Bars({ rows }: { rows: { name: string; value: number }[] }) {
  const most = Math.max(1, ...rows.map(({ value }) => value));
  if (rows.length === 0) return <Text style={[styles.muted, { marginTop: 8 }]}>Nothing in this time</Text>;
  return (
    <View style={{ marginTop: 6 }}>
      {rows.map(({ name, value }) => (
        <View key={name} style={s.bar} accessible accessibilityLabel={`${name}: ${value}`}>
          <Text style={s.barName} numberOfLines={1}>
            {name}
          </Text>
          <View style={s.track}>
            <View style={[s.fill, { width: `${(value / most) * 100}%` }]} />
          </View>
          <Text style={s.barValue}>{value}</Text>
        </View>
      ))}
    </View>
  );
}

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={s.row}>
      <Text style={[styles.muted, { flex: 1 }]}>{label}</Text>
      <Text style={[s.name, strong && { color: C.greenDeep, fontFamily: F.bold }]}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, marginTop: 14 },
  title: { fontFamily: F.bold, fontSize: 16, color: C.text },
  name: { fontFamily: F.semi, fontSize: 14.5, color: C.text },
  person: { paddingVertical: 8, gap: 2 },
  line: { borderTopWidth: 1, borderTopColor: C.border },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  barName: { width: 104, fontFamily: F.regular, fontSize: 13, color: C.muted },
  track: { flex: 1, height: 10, borderRadius: 5, backgroundColor: '#F4EEEA', overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 5, backgroundColor: C.orange },
  barValue: { minWidth: 26, textAlign: 'right', fontFamily: F.semi, fontSize: 13, color: C.text },
});
