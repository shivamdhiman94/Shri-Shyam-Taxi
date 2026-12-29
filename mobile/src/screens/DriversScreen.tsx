import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { openChat } from '../api/chat';
import { choosePicture, uploadPicture } from '../api/files';
import { changeDriver, loadCars, loadDrivers, saveDriver } from '../api/fleet';
import { isMobileNumber, toMobileNumber } from '../auth/rules';
import { Chip } from '../components/BookingFilters';
import { Button } from '../components/Button';
import { DateTimeField } from '../components/DateTimeField';
import { FormField } from '../components/FormField';
import { Header } from '../components/Header';
import { Icon } from '../components/Icon';
import { Line } from '../components/Line';
import { Notice } from '../components/Notice';
import { PrivatePicture } from '../components/PrivatePicture';
import { call } from '../components/ReceivedTrip';
import { SmallButton } from '../components/SmallButton';
import { useBack } from '../components/useBack';
import { dateText, daysAgo } from '../data/bookingRules';
import { confirm, useAction } from '../data/useAction';
import { useLoad } from '../data/useLoad';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { DriverForm, DriverRecord } from '../types';

type Props = {
  // The supplier whose drivers these are. Missing for an admin, who sees and corrects all of them.
  supplierId?: string;
  onOpenChat?: (chatId: string) => void;
  onBack: () => void;
};

export function DriversScreen({ supplierId, onOpenChat, onBack }: Props) {
  // The driver being changed, or "new".
  const [editing, setEditing] = useState<DriverRecord | 'new' | null>(null);
  const [search, setSearch] = useState('');
  const list = useLoad(() => loadDrivers(supplierId), supplierId);
  const { busy, run } = useAction();
  useBack(onBack);

  if (editing) {
    return (
      <EditDriver
        driver={editing === 'new' ? null : editing}
        supplierId={editing === 'new' ? supplierId! : editing.supplierId}
        onDone={() => {
          setEditing(null);
          void list.again(true);
        }}
        onBack={() => setEditing(null)}
      />
    );
  }

  const today = daysAgo(0);
  const setActive = (driver: DriverRecord) => {
    const work = () =>
      void run(
        'Not changed',
        () => changeDriver(driver.id, { is_active: !driver.active }),
        () => void list.again(true),
      );
    if (!driver.active) return work();
    confirm('Deactivate this driver?', `${driver.name} gets no new trips.`, 'Deactivate', work);
  };
  const addPhoto = (driver: DriverRecord) =>
    void run(
      'Photo not saved',
      async () => {
        const picture = await choosePicture(true);
        if (!picture) return;
        const path = await uploadPicture('driver-photos', `${driver.supplierId}/${driver.id}`, picture);
        await changeDriver(driver.id, { photo_path: path });
      },
      () => void list.again(true),
    );

  const text = search.trim().toLowerCase();
  const shown = list.data?.filter((one) =>
    [one.name, one.phone, one.supplier, one.licence].some((part) => part?.toLowerCase().includes(text)),
  );
  return (
    <>
      <Header title={supplierId ? 'Manage Drivers' : 'Drivers'} onBack={onBack} />
      {supplierId && <Button title="Add Driver" onPress={() => setEditing('new')} />}
      {(list.data?.length ?? 0) > 5 && (
        <FormField label="Search" value={search} onChangeText={setSearch} placeholder="Name, number or licence" />
      )}
      <Notice
        problem={list.problem}
        loading={!list.data}
        onRetry={() => void list.again()}
        empty={shown?.length === 0 && (text ? 'No driver found' : 'No drivers yet')}
      />
      {shown?.map((driver) => {
        const expired = driver.licenceUntil !== null && driver.licenceUntil < today;
        return (
          <View key={driver.id} style={[styles.card, s.card]}>
            <View style={s.top}>
              {driver.photo ? (
                <PrivatePicture
                  folder="driver-photos"
                  path={driver.photo}
                  label={`Photo of ${driver.name}`}
                  style={s.photo}
                />
              ) : (
                <View style={[s.photo, styles.round]}>
                  <Icon name="account" size={32} color={C.navy} />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <Text style={s.name}>{driver.name}</Text>
                <Text style={[styles.muted, { color: driver.active ? C.greenDeep : C.red }]}>
                  {!driver.active ? 'Not active' : driver.available ? 'Active' : 'Active, off duty'}
                </Text>
              </View>
            </View>
            {!supplierId && driver.supplier && <Line label="Supplier" value={driver.supplier} />}
            <Line label="Mobile Number" value={toMobileNumber(driver.phone)} />
            <Line label="Licence" value={driver.licence ?? 'Not added yet'} />
            {driver.licenceUntil && (
              <Line label="Valid until" value={`${dateText(driver.licenceUntil)}${expired ? ' (expired)' : ''}`} />
            )}
            <Line label="App account" value={driver.hasLogin ? 'Connected' : 'Not connected yet'} />
            {!driver.hasLogin && driver.active && supplierId && (
              <Text style={[styles.muted, { marginTop: 8 }]}>
                The driver signs up in this app with the number above and accepts your invite there.
              </Text>
            )}
            <View style={s.buttons}>
              <SmallButton title="Edit" icon="pencil" onPress={() => setEditing(driver)} />
              {supplierId && (
                <SmallButton title="Photo" icon="camera" color={C.navy} onPress={() => addPhoto(driver)} />
              )}
              <SmallButton title="Call" icon="phone" color={C.green} onPress={() => void call(driver.phone)} />
              {supplierId && driver.hasLogin && driver.active && onOpenChat && (
                <SmallButton
                  title="Chat"
                  icon="ion:chatbubble-ellipses"
                  onPress={() =>
                    void run('Chat not opened', () => openChat('supplier_driver', undefined, driver.id), onOpenChat)
                  }
                />
              )}
              <SmallButton
                title={driver.active ? 'Deactivate' : 'Activate'}
                color={driver.active ? C.red : C.green}
                onPress={() => !busy && setActive(driver)}
              />
            </View>
          </View>
        );
      })}
    </>
  );
}

type EditProps = { driver: DriverRecord | null; supplierId: string; onDone: () => void; onBack: () => void };

function EditDriver({ driver, supplierId, onDone, onBack }: EditProps) {
  const [form, setForm] = useState<DriverForm>({
    name: driver?.name ?? '',
    phone: toMobileNumber(driver?.phone ?? ''),
    licence: driver?.licence ?? '',
    licenceUntil: driver?.licenceUntil ?? '',
    usualVehicleId: driver?.usualVehicleId ?? null,
  });
  const set = (change: Partial<DriverForm>) => setForm({ ...form, ...change });
  const cars = useLoad(() => loadCars(supplierId), supplierId);
  const { busy, run } = useAction();
  useBack(onBack);
  const save = () => {
    if (!form.name.trim()) return Alert.alert('Enter name', 'Please enter the name of the driver.');
    if (!isMobileNumber(form.phone)) {
      return Alert.alert('Enter valid number', 'Please enter a 10-digit mobile number.');
    }
    if (!form.licence.trim() || !form.licenceUntil) {
      return Alert.alert('Enter licence', 'Please enter the licence number and until when it is valid.');
    }
    void run('Not saved', () => saveDriver(supplierId, driver?.id ?? null, form), onDone);
  };
  return (
    <>
      <Header title={driver ? 'Edit Driver' : 'Add Driver'} onBack={onBack} />
      <FormField
        label="Name"
        value={form.name}
        onChangeText={(name) => set({ name })}
        placeholder="Enter the name of the driver"
        autoCapitalize="words"
        maxLength={100}
      />
      <FormField
        label="Mobile Number"
        value={form.phone}
        onChangeText={(phone) => set({ phone: toMobileNumber(phone) })}
        placeholder="10-digit mobile number"
        keyboardType="phone-pad"
        // The account of the driver belongs to this number.
        locked={driver?.hasLogin}
      />
      <FormField
        label="Licence Number"
        value={form.licence}
        onChangeText={(licence) => set({ licence })}
        placeholder="As on the driving licence"
        autoCapitalize="characters"
        maxLength={30}
      />
      <Text style={s.label}>Licence valid until</Text>
      <View style={{ flexDirection: 'row' }}>
        <DateTimeField
          mode="date"
          label="Select Date"
          value={form.licenceUntil}
          onChange={(licenceUntil) => set({ licenceUntil })}
        />
      </View>
      <Text style={s.label}>Usual Vehicle (optional)</Text>
      <View style={s.chips}>
        {cars.data
          ?.filter(({ active, id }) => active || id === form.usualVehicleId)
          .map(({ id, registration }) => (
            <Chip
              key={id}
              label={registration}
              on={form.usualVehicleId === id}
              onPress={() => set({ usualVehicleId: form.usualVehicleId === id ? null : id })}
            />
          ))}
        {cars.data?.length === 0 && <Text style={styles.muted}>No vehicle added yet</Text>}
        {cars.problem && <Text style={styles.muted}>{cars.problem}</Text>}
      </View>
      <Button title={busy ? 'Saving...' : 'Save'} onPress={save} />
    </>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, marginTop: 14 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  photo: { width: 54, height: 54, borderRadius: 27, backgroundColor: '#DCDADF' },
  name: { fontFamily: F.bold, fontSize: 16.5, color: C.text, marginBottom: 2 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  label: { fontFamily: F.semi, fontSize: 14.5, color: C.text, marginTop: 16, marginBottom: 8, marginLeft: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
