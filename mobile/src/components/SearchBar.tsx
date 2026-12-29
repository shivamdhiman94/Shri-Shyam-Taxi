import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import { Icon } from './Icon';

type Props = {
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  // For a list that is searched somewhere else, when the person finishes typing.
  onSubmit?: () => void;
  onFilter: () => void;
  // A filter is on.
  filtered?: boolean;
};

export function SearchBar(p: Props) {
  const { value, onChangeText, placeholder, onSubmit, onFilter, filtered = false } = p;
  return (
    <View style={s.row}>
      <View style={[styles.card, s.field]}>
        <Icon name="ion:search-outline" size={20} color={C.muted} />
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={C.muted}
          accessibilityLabel={placeholder}
          returnKeyType="search"
          onSubmitEditing={onSubmit}
          style={s.input}
        />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Filter"
        accessibilityState={{ selected: filtered }}
        style={[styles.card, s.filter]}
        onPress={onFilter}
      >
        <Icon name="tune" size={22} color={filtered ? C.gold : C.text} />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12 },
  field: { flex: 1, height: 50, borderRadius: 25, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, gap: 10 },
  input: { flex: 1, minWidth: 0, height: '100%', padding: 0, fontFamily: F.regular, fontSize: 14.5, color: C.text },
  filter: { width: 50, height: 50, borderRadius: 25, alignItems: 'center', justifyContent: 'center' },
});
