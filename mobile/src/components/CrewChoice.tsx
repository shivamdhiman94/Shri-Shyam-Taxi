import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { loadCrew } from '../api/trips';
import { useLoad } from '../data/useLoad';
import { vehicleName } from '../data/vehicles';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { CrewChoice as Choice } from '../types';
import { Button } from './Button';
import { Icon } from './Icon';
import { Notice } from './Notice';

type Props = {
  bookingId: string;
  // The vehicle type the customer asked for.
  wanted: string;
  // Only for admins.
  supplierId?: string;
  now: { driverId: string | null; carId: string | null };
  busy: boolean;
  // An admin may leave the choice to the supplier.
  optional?: boolean;
  onSave: (driverId: string | null, carId: string | null) => void;
};

// Chooses the driver and the vehicle for a trip. The database refuses anyone who is not free, also when this list is
// out of date.
export function CrewChoice({ bookingId, wanted, supplierId, now, busy, optional = false, onSave }: Props) {
  const crew = useLoad(() => loadCrew(bookingId, supplierId), `${bookingId} ${supplierId}`);
  const [driverId, setDriverId] = useState(now.driverId);
  const [carId, setCarId] = useState(now.carId);
  const drivers = crew.data?.filter(({ kind }) => kind === 'driver') ?? [];
  const cars = crew.data?.filter(({ kind }) => kind === 'vehicle') ?? [];
  if (!crew.data) {
    return <Notice problem={crew.problem} loading={crew.loading} onRetry={() => void crew.again()} />;
  }

  const chooseDriver = ({ id, usualVehicleId }: Choice) => {
    if (id === driverId && optional) return setDriverId(null);
    setDriverId(id);
    // The vehicle this driver usually has, if it is free.
    if (!carId && cars.some((car) => car.id === usualVehicleId && !car.problem)) setCarId(usualVehicleId);
  };
  const row = (choice: Choice, on: boolean, onPress: () => void) => {
    const text =
      choice.problem ??
      (choice.kind === 'vehicle'
        ? `${vehicleName(choice.vehicle ?? '')}${choice.vehicle === wanted ? '' : ' (another type was asked for)'}`
        : null);
    return (
      <Pressable
        key={choice.id}
        accessibilityRole="radio"
        accessibilityLabel={choice.name}
        accessibilityState={{ checked: on, disabled: choice.problem !== null }}
        disabled={choice.problem !== null}
        style={[s.row, choice.problem !== null && { opacity: 0.5 }]}
        onPress={onPress}
      >
        <Icon name={choice.kind === 'driver' ? 'account-tie-hat' : 'car-side'} />
        <View style={{ flex: 1 }}>
          <Text style={s.name}>{choice.name}</Text>
          {text && <Text style={[styles.muted, { fontSize: 13 }]}>{text}</Text>}
        </View>
        <View style={[styles.round, s.radio, on && { borderColor: C.orange }]}>
          {on && <View style={[styles.round, s.dot]} />}
        </View>
      </Pressable>
    );
  };

  const ready = optional ? (driverId === null) === (carId === null) : driverId && carId;
  return (
    <View>
      <Text style={s.label}>Driver</Text>
      {drivers.map((one) => row(one, one.id === driverId, () => chooseDriver(one)))}
      {drivers.length === 0 && <Text style={styles.muted}>No active driver</Text>}
      <Text style={s.label}>Vehicle</Text>
      {cars.map((one) =>
        row(one, one.id === carId, () => setCarId(one.id === carId && optional ? null : one.id)),
      )}
      {cars.length === 0 && <Text style={styles.muted}>No active vehicle</Text>}
      {ready ? (
        <Button
          title={busy ? 'Saving...' : driverId ? 'Assign Driver' : 'Assign Supplier Only'}
          onPress={() => onSave(driverId, carId)}
        />
      ) : (
        <Text style={[styles.muted, { marginTop: 14 }]}>Please choose a driver and a vehicle.</Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  label: { fontFamily: F.semi, fontSize: 14.5, color: C.text, marginTop: 16, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 6 },
  name: { fontFamily: F.medium, fontSize: 15, color: C.text },
  radio: { width: 21, height: 21, borderWidth: 2, borderColor: '#BDBCC4' },
  dot: { width: 11, height: 11, backgroundColor: C.orange },
});
