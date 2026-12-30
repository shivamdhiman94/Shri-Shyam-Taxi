import { StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import { Icon } from './Icon';

// "inCard" makes the field darker, because a card has the same colour as a field.
type Props = TextInputProps & { label: string; locked?: boolean; inCard?: boolean };

// A label with a line to type in. A locked field shows a value that cannot be changed.
export function FormField({ label, locked = false, inCard = false, ...props }: Props) {
  return (
    <View style={{ marginTop: 16 }}>
      <Text style={s.label}>{label}</Text>
      <View style={[styles.card, s.box, inCard && { backgroundColor: C.bg }]}>
        <TextInput
          accessibilityLabel={label}
          accessibilityState={{ disabled: locked }}
          editable={!locked}
          placeholderTextColor={C.muted}
          style={[s.input, locked && { color: C.muted }]}
          {...props}
        />
        {locked && <Icon name="lock" size={20} color={C.muted} />}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  label: { fontFamily: F.semi, fontSize: 14, color: C.text, marginBottom: 8, marginLeft: 4 },
  box: { height: 54, borderRadius: 27, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20 },
  input: { flex: 1, height: '100%', padding: 0, fontFamily: F.regular, fontSize: 15, color: C.text },
});
