import { StyleSheet, Switch, Text, View } from 'react-native';
import { loadRunningTrip, setAvailable } from '../api/trips';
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
          <Text style={styles.muted}>{available ? 'Customers can choose you.' : 'Customers do not see your offers.'}</Text>
        </View>
        <Switch
          accessibilityLabel="On duty"
          value={available}
          disabled={busy}
          onValueChange={change}
          trackColor={{ true: C.gold, false: C.raised }}
          thumbColor={C.text}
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

const s = StyleSheet.create({
  card: { padding: 18, marginBottom: 14 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontFamily: F.bold, fontSize: 16, color: C.text },
});
