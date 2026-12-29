import { Pressable, StyleSheet, Text } from 'react-native';
import { C, F } from '../theme/colors';
import { Icon } from './Icon';

export function Button({ title, onPress, arrow = false }: { title: string; onPress: () => void; arrow?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [s.button, pressed && { backgroundColor: C.goldDark }]}
    >
      <Text style={s.text}>{title}</Text>
      {arrow && <Icon name="ion:arrow-forward" size={20} color={C.ink} />}
    </Pressable>
  );
}

const s = StyleSheet.create({
  button: {
    minHeight: 54,
    borderRadius: 27,
    paddingHorizontal: 20,
    backgroundColor: C.gold,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  text: { fontFamily: F.semi, fontSize: 16, color: C.ink },
});
