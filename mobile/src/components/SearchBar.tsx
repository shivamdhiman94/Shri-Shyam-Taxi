import { Alert, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import { Icon } from './Icon';

type Props = { value: string; onChangeText: (text: string) => void; placeholder: string };

export function SearchBar({ value, onChangeText, placeholder }: Props) {
  return (
    <View style={s.row}>
      <View style={[styles.card, s.field]}>
        <Icon name="ion:search-outline" size={23} color="#7A7E99" />
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={C.muted}
          accessibilityLabel={placeholder}
          style={s.input}
        />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Filter"
        style={[styles.card, s.filter]}
        onPress={() => Alert.alert('Filter', 'Filters will be available in the full app.')}
      >
        <Icon name="tune" size={25} color={C.navy} />
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12 },
  field: { flex: 1, height: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, gap: 10 },
  input: { flex: 1, height: '100%', padding: 0, fontFamily: F.regular, fontSize: 15.5, color: C.text },
  filter: { width: 54, height: 52, alignItems: 'center', justifyContent: 'center' },
});
