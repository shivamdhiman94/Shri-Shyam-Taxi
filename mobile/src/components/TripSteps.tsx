import { StyleSheet, Text, View } from 'react-native';
import { momentText } from '../data/bookingRules';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { BookingStatus, Progress } from '../types';
import { RoadDot, RoadLine } from './RoadLine';

type Props = { progress: Progress; status: BookingStatus; startedAt: Date | null };

// What the driver has done so far.
export function TripSteps({ progress, status, startedAt }: Props) {
  const started = status === 'on_trip' || status === 'payment_due';
  const steps = [
    { label: 'Driver chosen', at: progress.acceptedAt, done: progress.acceptedAt !== null },
    { label: 'Driver on the way', at: progress.arrivingAt, done: progress.arrivingAt !== null },
    { label: 'Arrived at pickup', at: progress.arrivedAt, done: progress.arrivedAt !== null },
    { label: 'Trip started', at: startedAt, done: started },
  ];
  return (
    <View style={{ marginTop: 14 }}>
      {steps.map(({ label, at, done }, i) => {
        const color = done ? C.gold : C.off;
        const last = i === steps.length - 1;
        return (
          <View
            key={label}
            style={[s.row, !last && { minHeight: 58 }]}
            accessible
            accessibilityLabel={`${label}: ${done ? (at ? momentText(at) : 'done') : 'not yet'}`}
          >
            <View style={s.road}>
              <RoadDot color={color} full={done} />
              {!last && <RoadLine color={color} />}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[s.label, !done && { fontFamily: F.medium, color: C.muted }]}>{label}</Text>
              {done && at && <Text style={styles.muted}>{momentText(at)}</Text>}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 16 },
  road: { alignItems: 'center', paddingTop: 4 },
  label: { fontFamily: F.semi, fontSize: 15.5, lineHeight: 22, color: C.text },
});
