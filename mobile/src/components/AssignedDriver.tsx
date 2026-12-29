import { StyleSheet, Text, View } from 'react-native';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Booking } from '../types';

// Who drives an active booking.
export function AssignedDriver({ driver }: { driver: Booking['driver'] }) {
  if (driver === null || driver === 'unknown') {
    return <Text style={styles.muted}>{driver ? 'Could not load driver' : 'Driver not assigned yet'}</Text>;
  }
  return (
    <View>
      <Text style={s.name}>{driver.name}</Text>
      {driver.car && <Text style={styles.muted}>{driver.car}</Text>}
    </View>
  );
}

const s = StyleSheet.create({ name: { fontFamily: F.semi, fontSize: 15.5, lineHeight: 22, color: C.text } });
