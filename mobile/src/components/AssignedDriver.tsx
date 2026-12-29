import { StyleSheet, Text, View } from 'react-native';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Booking } from '../types';
import { Icon } from './Icon';

// Who drives an active booking.
export function AssignedDriver({ driver }: { driver: Booking['driver'] }) {
  const known = driver !== null && driver !== 'unknown';
  return (
    <View style={s.row}>
      <View style={[styles.round, s.face]}>
        <Icon name="face-man" size={17} color="#2A1503" />
      </View>
      {known ? (
        <View style={{ flex: 1 }}>
          <Text style={styles.muted}>Assigned Driver</Text>
          <Text style={s.name}>{[driver.name, driver.car].filter(Boolean).join(' • ')}</Text>
        </View>
      ) : (
        <Text style={[styles.muted, { flex: 1 }]}>
          {driver === 'unknown' ? 'Could not load driver' : 'Driver not assigned yet'}
        </Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  face: { width: 21, height: 21, backgroundColor: '#FDA437' },
  name: { fontFamily: F.semi, fontSize: 14.5, color: C.greenDeep, marginTop: 2 },
});
