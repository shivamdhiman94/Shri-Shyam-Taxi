import { Pressable, StyleSheet, Text, View } from 'react-native';
import { C, F } from '../theme/colors';

type Props<T extends string> = { options: readonly T[]; value: T; onChange: (value: T) => void };

export function Segment<T extends string>({ options, value, onChange }: Props<T>) {
  return (
    <View style={s.track}>
      {options.map((option) => (
        <Pressable
          key={option}
          accessibilityRole="tab"
          accessibilityState={{ selected: option === value }}
          onPress={() => onChange(option)}
          style={[s.item, option === value && s.active]}
        >
          <Text style={[s.text, option === value && s.activeText]} numberOfLines={1} adjustsFontSizeToFit>
            {option}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  track: {
    flexDirection: 'row',
    height: 50,
    padding: 4,
    borderRadius: 25,
    backgroundColor: C.surface,
    marginTop: 6,
    marginBottom: 16,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 21, paddingHorizontal: 8 },
  active: { backgroundColor: C.gold },
  text: { fontFamily: F.semi, fontSize: 14, color: C.muted },
  activeText: { color: C.ink },
});
