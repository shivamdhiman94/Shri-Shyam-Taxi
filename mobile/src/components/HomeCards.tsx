import { StyleSheet, Switch, Text, View } from 'react-native';
import { acceptInvite, loadInvites, loadRunningTrip, setAvailable } from '../api/trips';
import { stopSharing, useSharing } from '../data/sharing';
import { useAction } from '../data/useAction';
import { useEvery, useLoad } from '../data/useLoad';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import { Button } from './Button';

type DriverProps = { available: boolean; onChanged: () => void; onOpen: (bookingId: string) => void };

// For drivers: whether they take trips, and the way back to the trip that is running.
export function DriverCard({ available, onChanged, onOpen }: DriverProps) {
  const { busy, run } = useAction();
  const trip = useLoad(loadRunningTrip);
  const sharing = useSharing();
  useEvery(60, () => void trip.again(true));
  const change = (on: boolean) =>
    void run(
      'Not changed',
      () => setAvailable(on),
      () => {
        if (!on) void stopSharing();
        onChanged();
      },
    );
  return (
    <View style={[styles.card, s.card]}>
      <View style={s.row}>
        <View style={{ flex: 1 }}>
          <Text style={s.title}>{available ? 'You are on duty' : 'You are off duty'}</Text>
          <Text style={styles.muted}>{available ? 'You can get new trips.' : 'You get no new trips.'}</Text>
        </View>
        <Switch
          accessibilityLabel="On duty"
          value={available}
          disabled={busy}
          onValueChange={change}
          trackColor={{ true: C.orange, false: '#C9C6CF' }}
          thumbColor={C.white}
        />
      </View>
      {trip.data && (
        <>
          <Text style={[styles.muted, { marginTop: 12 }]}>
            {sharing.bookingId === trip.data
              ? 'Your trip is running and your location is shared.'
              : 'Your trip is running. Your location is not shared.'}
          </Text>
          <Button title="Open Trip" onPress={() => onOpen(trip.data!)} />
        </>
      )}
    </View>
  );
}

// For customers whom a supplier has added as a driver.
export function InviteCards({ onAccepted }: { onAccepted: () => void }) {
  const invites = useLoad(loadInvites);
  const { busy, run } = useAction();
  return invites.data?.map(({ driver_id, supplier_name }) => (
    <View key={driver_id} style={[styles.card, s.card]}>
      <Text style={s.title}>{supplier_name} added you as a driver</Text>
      <Text style={[styles.muted, { marginTop: 4 }]}>
        After you accept, you get trips from them. You can then no longer book trips with this account.
      </Text>
      <Button
        title={busy ? 'Please wait...' : 'Accept'}
        onPress={() => void run('Not accepted', () => acceptInvite(driver_id), onAccepted)}
      />
    </View>
  ));
}

const s = StyleSheet.create({
  card: { padding: 16, marginBottom: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontFamily: F.bold, fontSize: 16, color: C.text },
});
