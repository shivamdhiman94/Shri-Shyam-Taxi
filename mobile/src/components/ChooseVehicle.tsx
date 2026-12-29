import { View } from 'react-native';
import { vehicles } from '../data/vehicles';
import { Chip } from './BookingFilters';

export function ChooseVehicle({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {vehicles.map(({ id, name }) => (
        <Chip key={id} label={name} on={value === id} onPress={() => onChange(id)} />
      ))}
    </View>
  );
}
