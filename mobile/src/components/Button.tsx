import { Pressable, StyleSheet, Text } from 'react-native';
import { C, F } from '../theme/colors';
import { Icon } from './Icon';

export function Button({ title, onPress, arrow = false }: { title: string; onPress: () => void; arrow?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [s.button, pressed && { backgroundColor: C.orangeDark }]}
    >
      <Text style={s.text}>{title}</Text>
      {arrow && <Icon name="ion:arrow-forward" size={20} color={C.white} />}
    </Pressable>
  );
}

const s = StyleSheet.create({
  button: {
    height: 52,
    borderRadius: 20,
    backgroundColor: C.orange,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  text: { fontFamily: F.semi, fontSize: 17, color: C.white },
});
