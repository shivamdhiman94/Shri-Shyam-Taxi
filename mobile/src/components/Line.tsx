import { StyleSheet, Text, View } from 'react-native';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';

// One detail in a card: its name, and the value beside it.
export function Line({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.row}>
      <Text style={[styles.muted, { width: 118 }]}>{label}</Text>
      <Text style={s.value}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10, marginTop: 10 },
  value: { flex: 1, fontFamily: F.semi, fontSize: 14.5, color: C.text },
});
