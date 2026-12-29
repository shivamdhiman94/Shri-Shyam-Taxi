import { Pressable, StyleSheet, Text, View } from 'react-native';
import { C, F } from '../theme/colors';
import { Icon } from './Icon';

type Props = { title: string; onBack?: () => void; onSupport?: () => void };

export function Header({ title, onBack, onSupport }: Props) {
  return (
    <View style={s.header}>
      <View style={s.side}>
        {onBack && (
          <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={12} onPress={onBack}>
            <Icon name="ion:arrow-back" size={25} color={C.navy} />
          </Pressable>
        )}
      </View>
      <Text style={s.title} accessibilityRole="header" numberOfLines={1}>
        {title}
      </Text>
      <View style={[s.side, { alignItems: 'flex-end' }]}>
        {onSupport && (
          <Pressable accessibilityRole="button" accessibilityLabel="Support" hitSlop={12} onPress={onSupport}>
            <Icon name="headset" size={27} color={C.navy} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  header: { height: 56, flexDirection: 'row', alignItems: 'center' },
  side: { width: 40 },
  title: {
    flex: 1,
    textAlign: 'center',
    fontFamily: F.bold,
    fontSize: 20,
    letterSpacing: -0.4,
    color: C.text,
  },
});
