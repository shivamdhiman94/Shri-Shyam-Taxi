import { StyleSheet, Text, TextInput, View } from 'react-native';
import { C, F } from '../theme/colors';
import { Icon } from './Icon';

type Props = { label: string; value: string; onChangeText: (s: string) => void; placeholder: string };

// A place: pin, label with the text to type below it, and the arrow.
export function Field({ label, value, onChangeText, placeholder }: Props) {
  return (
    <View style={s.row}>
      <Icon name="map-marker" size={31} />
      <View style={{ flex: 1 }}>
        <Text style={s.label}>{label}</Text>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={C.muted}
          accessibilityLabel={label}
          style={s.input}
        />
      </View>
      <View style={{ transform: [{ rotate: '45deg' }] }}>
        <Icon name="navigation" size={23} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, height: 62 },
  label: { fontFamily: F.semi, fontSize: 14.5, color: C.text },
  input: { fontFamily: F.regular, fontSize: 14.5, color: C.text, padding: 0, height: 24 },
});
