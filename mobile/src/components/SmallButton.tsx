import { Pressable, StyleSheet, Text } from 'react-native';
import { C } from '../theme/colors';
import { styles } from '../theme/styles';
import { Icon, type IconName } from './Icon';

type Props = { title: string; icon?: IconName; onPress: () => void; color?: string };

// A button beside others, in a card or list.
export function SmallButton({ title, icon, onPress, color = C.gold }: Props) {
  const text = color === C.raised ? C.text : C.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      hitSlop={6}
      style={({ pressed }) => [styles.pill, s.button, { backgroundColor: color }, pressed && { opacity: 0.8 }]}
      onPress={onPress}
    >
      {icon && <Icon name={icon} size={18} color={text} />}
      <Text style={[styles.pillText, { color: text }]}>{title}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({ button: { height: 40, gap: 8, paddingHorizontal: 16 } });
