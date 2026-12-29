import { Pressable, StyleSheet, Text, View } from 'react-native';
import { C, F } from '../theme/colors';
import { shadow } from '../theme/styles';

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
    height: 52,
    borderRadius: 20,
    backgroundColor: C.card,
    marginTop: 6,
    marginBottom: 16,
    ...shadow,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 20, paddingHorizontal: 8 },
  active: { backgroundColor: C.orange },
  text: { fontFamily: F.semi, fontSize: 15.5, color: C.text },
  activeText: { color: C.white },
});
