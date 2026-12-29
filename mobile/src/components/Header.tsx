import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import { Icon } from './Icon';

// "right" stands at the end of the line.
type Props = { title: string; onBack?: () => void; onSupport?: () => void; right?: ReactNode };

// A page that opens on top of another has a way back. A tab has a large title instead.
export function Header({ title, onBack, onSupport, right }: Props) {
  return (
    <View style={s.header}>
      {onBack && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={8}
          style={styles.roundButton}
          onPress={onBack}
        >
          <Icon name="ion:arrow-back" size={21} color={C.text} />
        </Pressable>
      )}
      <Text style={[s.title, !onBack && s.large]} accessibilityRole="header" numberOfLines={1}>
        {title}
      </Text>
      {right}
      {onSupport && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Support"
          hitSlop={8}
          style={styles.roundButton}
          onPress={onSupport}
        >
          <Icon name="headset" size={21} color={C.text} />
        </Pressable>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  header: { minHeight: 64, marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 14 },
  title: { flex: 1, fontFamily: F.semi, fontSize: 18, letterSpacing: -0.4, color: C.text },
  large: { fontFamily: F.bold, fontSize: 31, letterSpacing: -1.1 },
});
