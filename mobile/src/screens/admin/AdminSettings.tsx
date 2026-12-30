import { Alert, StyleSheet, Text, View } from 'react-native';
import { loadActivity } from '../../api/admin';
import { Button } from '../../components/Button';
import { Header } from '../../components/Header';
import { Notice } from '../../components/Notice';
import { useBack } from '../../components/useBack';
import { momentText, rupees, statusLabel } from '../../data/bookingRules';
import { usePages } from '../../data/useLoad';
import { C, F } from '../../theme/colors';
import { styles } from '../../theme/styles';
import type { Activity, BookingStatus } from '../../types';

const records: Record<string, string> = {
  profiles: 'Account',
  customers: 'Customer',
  suppliers: 'Driver account',
  vehicle_types: 'Vehicle type',
  drivers: 'Driver',
  vehicles: 'Vehicle',
  bookings: 'Booking',
  booking_assignments: 'Assignment',
  payments: 'Payment',
  complaints: 'Complaint',
  admins: 'Admin',
  report: 'Report',
};
const actions: Record<string, string> = {
  insert: 'added',
  update: 'changed',
  delete: 'removed',
  export: 'exported',
};

const words = (name: string) => name.replace(/_/g, ' ').replace(/ (id|at)$/, '');
function valueText(type: string, name: string, value: unknown): string {
  if (value === null || value === undefined) return 'empty';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (typeof value === 'number' && /amount|fee/.test(name)) return rupees(value);
  if (name.endsWith('_id')) return String(value).slice(0, 8);
  if (name.endsWith('_at')) return momentText(new Date(String(value)));
  // The status of a driver account or a complaint has its own words.
  return (/^booking/.test(type) && statusLabel[value as BookingStatus]) || String(value);
}
function changesOf({ type, action, previous, current, changed }: Activity): string[] {
  if (action !== 'update') {
    const values = Object.entries({ ...previous, ...current }).filter(([, value]) => value !== null);
    return values.map(([name, value]) => `${words(name)}: ${valueText(type, name, value)}`);
  }
  return changed.map((name) =>
    name in current || name in previous
      ? `${words(name)}: ${valueText(type, name, previous[name])} → ${valueText(type, name, current[name])}`
      : // The log never holds names, numbers or addresses.
        `${words(name)} was changed`,
  );
}

// How long a code counts, and what admins did. Nobody can change this log in the app.
export function AdminSettings({ onBack }: { onBack: () => void }) {
  useBack(onBack);
  const list = usePages(async (last?: Activity) => {
    const { activity, more } = await loadActivity(last?.id);
    return { items: activity, more };
  });
  const more = async () => {
    const problem = await list.loadMore();
    if (problem) Alert.alert('Could not load more', problem);
  };
  return (
    <>
      <Header title="Settings" onBack={onBack} />
      <View style={[styles.card, s.card]}>
        <Text style={s.title}>Security</Text>
        <Text style={[styles.muted, { marginTop: 6, lineHeight: 21 }]}>
          Your code counts for 12 hours. Blocking someone, deciding about a driver and exporting need a code of the last 15 minutes. Please log out on a phone that is not yours.
        </Text>
      </View>
      <Text style={[styles.sectionTitle, { marginTop: 22 }]}>Activity Log</Text>
      <Notice
        problem={list.problem}
        loading={!list.items}
        onRetry={() => void list.again()}
        empty={list.items?.length === 0 && 'Nothing yet'}
      />
      {list.items?.map((one) => (
        <View key={one.id} style={[styles.card, s.card]}>
          <Text style={s.title}>
            {records[one.type] ?? one.type} {actions[one.action] ?? one.action}
          </Text>
          <Text style={[styles.muted, { marginTop: 3 }]}>
            {one.who} • {momentText(one.at)}
          </Text>
          <Text style={[styles.muted, { fontSize: 12.5, marginTop: 3 }]} selectable>
            {one.record}
          </Text>
          {changesOf(one).map((change) => (
            <Text key={change} style={s.change}>
              {change}
            </Text>
          ))}
        </View>
      ))}
      {list.more && <Button title={list.adding ? 'Loading...' : 'Load More'} onPress={() => void more()} />}
    </>
  );
}

const s = StyleSheet.create({
  card: { padding: 14, marginTop: 12 },
  title: { fontFamily: F.semi, fontSize: 15, color: C.text },
  change: { fontFamily: F.medium, fontSize: 13.5, color: C.text, marginTop: 4 },
});
