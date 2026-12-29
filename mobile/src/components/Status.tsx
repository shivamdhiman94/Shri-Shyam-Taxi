import { StyleSheet, Text, View } from 'react-native';
import { statusColor, statusLabel } from '../data/bookingRules';
import { F } from '../theme/colors';
import type { Booking } from '../types';

// "● Assigned"
export function Status({ booking }: { booking: Pick<Booking, 'status'> }) {
  const color = statusColor(booking);
  return (
    <View style={s.row}>
      <View style={[s.dot, { backgroundColor: color }]} />
      <Text style={[s.text, { color }]}>{statusLabel[booking.status]}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  text: { fontFamily: F.medium, fontSize: 13 },
});
