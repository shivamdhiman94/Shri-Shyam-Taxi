import { StyleSheet, Text, View } from 'react-native';
import { momentText } from '../data/bookingRules';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { BookingStatus, Progress } from '../types';
import { Icon } from './Icon';

type Props = { progress: Progress; status: BookingStatus; startedAt: Date | null };

// What the driver has done so far.
export function TripSteps({ progress, status, startedAt }: Props) {
  const started = status === 'on_trip';
  const steps = [
    { label: 'Driver accepted', at: progress.acceptedAt, done: progress.acceptedAt !== null },
    { label: 'Driver on the way', at: progress.arrivingAt, done: progress.arrivingAt !== null },
    { label: 'Arrived at pickup', at: progress.arrivedAt, done: progress.arrivedAt !== null },
    { label: 'Trip started', at: startedAt, done: started },
  ];
  return (
    <View style={{ marginTop: 8 }}>
      {steps.map(({ label, at, done }) => (
        <View
          key={label}
          style={s.row}
          accessible
          accessibilityLabel={`${label}: ${done ? (at ? momentText(at) : 'done') : 'not yet'}`}
        >
          <Icon
            name={done ? 'ion:checkmark-circle' : 'ion:ellipse-outline'}
            size={21}
            color={done ? C.green : '#BDBCC4'}
          />
          <Text style={[s.label, !done && { color: C.muted }]}>{label}</Text>
          {done && at && <Text style={[styles.muted, { fontSize: 13 }]}>{momentText(at)}</Text>}
        </View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 8 },
  label: { flexGrow: 1, fontFamily: F.medium, fontSize: 14.5, color: C.text },
});
