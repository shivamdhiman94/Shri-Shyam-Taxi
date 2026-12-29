import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { loadCars, saveCar, setCarActive } from '../api/fleet';
import { Button } from '../components/Button';
import { ChooseVehicle } from '../components/ChooseVehicle';
import { FormField } from '../components/FormField';
import { Header } from '../components/Header';
import { Icon } from '../components/Icon';
import { Notice } from '../components/Notice';
import { SmallButton } from '../components/SmallButton';
import { useBack } from '../components/useBack';
import { confirm, useAction } from '../data/useAction';
import { useLoad } from '../data/useLoad';
import { vehicleName } from '../data/vehicles';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Car, CarForm } from '../types';

// The vehicles of one supplier, or for an admin, without "supplierId", all of them.
export function VehiclesScreen({ supplierId, onBack }: { supplierId?: string; onBack: () => void }) {
  const [editing, setEditing] = useState<Car | 'new' | null>(null);
  const [search, setSearch] = useState('');
  const list = useLoad(() => loadCars(supplierId), supplierId);
  const { busy, run } = useAction();
  useBack(onBack);

  if (editing) {
    return (
      <EditCar
        car={editing === 'new' ? null : editing}
        supplierId={editing === 'new' ? supplierId! : editing.supplierId}
        onDone={() => {
          setEditing(null);
          void list.again(true);
        }}
        onBack={() => setEditing(null)}
      />
    );
  }

  const setActive = (car: Car) => {
    const work = () =>
      void run('Not changed', () => setCarActive(car.id, !car.active), () => void list.again(true));
    if (!car.active) return work();
    confirm('Deactivate this vehicle?', `${car.registration} gets no new trips.`, 'Deactivate', work);
  };
  const text = search.trim().toLowerCase();
  const shown = list.data?.filter((one) =>
    [one.registration, one.model, one.supplier, vehicleName(one.vehicle)].some((part) =>
      part?.toLowerCase().includes(text),
    ),
  );
  return (
    <>
      <Header title={supplierId ? 'Manage Vehicles' : 'Vehicles'} onBack={onBack} />
      {supplierId && <Button title="Add Vehicle" onPress={() => setEditing('new')} />}
      {(list.data?.length ?? 0) > 5 && (
        <FormField label="Search" value={search} onChangeText={setSearch} placeholder="Number, model or type" />
      )}
      <Notice
        problem={list.problem}
        loading={!list.data}
        onRetry={() => void list.again()}
        empty={shown?.length === 0 && (text ? 'No vehicle found' : 'No vehicles yet')}
      />
      {shown?.map((car) => (
        <View key={car.id} style={[styles.card, s.card]}>
          <View style={s.top}>
            <Icon name="car-side" size={33} />
            <View style={{ flex: 1 }}>
              <Text style={s.name}>{car.registration}</Text>
              <Text style={styles.muted}>{[vehicleName(car.vehicle), car.model].filter(Boolean).join(' • ')}</Text>
              {!supplierId && car.supplier && <Text style={styles.muted}>{car.supplier}</Text>}
              <Text style={[styles.muted, { color: car.active ? C.greenDeep : C.red }]}>
                {car.active ? 'Active' : 'Not active'}
              </Text>
            </View>
          </View>
          <View style={s.buttons}>
            <SmallButton title="Edit" icon="pencil" onPress={() => setEditing(car)} />
            <SmallButton
              title={car.active ? 'Deactivate' : 'Activate'}
              color={car.active ? C.red : C.green}
              onPress={() => !busy && setActive(car)}
            />
          </View>
        </View>
      ))}
    </>
  );
}

type EditProps = { car: Car | null; supplierId: string; onDone: () => void; onBack: () => void };

function EditCar({ car, supplierId, onDone, onBack }: EditProps) {
  const [form, setForm] = useState<CarForm>({
    vehicle: car?.vehicle ?? '',
    registration: car?.registration ?? '',
    model: car?.model ?? '',
  });
  const set = (change: Partial<CarForm>) => setForm({ ...form, ...change });
  const { busy, run } = useAction();
  useBack(onBack);
  const save = () => {
    if (!form.vehicle) return Alert.alert('Select Vehicle Type', 'Please choose the type of the vehicle.');
    if (form.registration.replace(/[^a-z0-9]/gi, '').length < 5) {
      return Alert.alert('Enter registration number', 'Please enter the number as on the number plate.');
    }
    void run('Not saved', () => saveCar(supplierId, car?.id ?? null, form), onDone);
  };
  return (
    <>
      <Header title={car ? 'Edit Vehicle' : 'Add Vehicle'} onBack={onBack} />
      <Text style={s.label}>Vehicle Type</Text>
      <ChooseVehicle value={form.vehicle} onChange={(vehicle) => set({ vehicle })} />
      <FormField
        label="Registration Number"
        value={form.registration}
        onChangeText={(registration) => set({ registration })}
        placeholder="For example UK07AB1234"
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={16}
      />
      <FormField
        label="Model (optional)"
        value={form.model}
        onChangeText={(model) => set({ model })}
        placeholder="For example Swift Dzire"
        maxLength={60}
      />
      <Button title={busy ? 'Saving...' : 'Save'} onPress={save} />
    </>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, marginTop: 14 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  name: { fontFamily: F.bold, fontSize: 16.5, color: C.text, marginBottom: 2 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  label: { fontFamily: F.semi, fontSize: 14.5, color: C.text, marginTop: 12, marginBottom: 8, marginLeft: 4 },
});
