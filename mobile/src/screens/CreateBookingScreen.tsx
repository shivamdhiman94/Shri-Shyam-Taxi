import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from '../components/Button';
import { DateTimeField } from '../components/DateTimeField';
import { Field } from '../components/Field';
import { FormField } from '../components/FormField';
import { Header } from '../components/Header';
import { Icon } from '../components/Icon';
import { Segment } from '../components/Segment';
import { toMobileNumber } from '../auth/rules';
import { fromIndianTime, oneYearFrom, problemWith } from '../data/bookingRules';
import { vehicles } from '../data/vehicles';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Account, BookingForm, TripType } from '../types';

type Props = {
  account: Account;
  form: BookingForm;
  setForm: (form: BookingForm) => void;
  busy: boolean;
  onPost: () => void;
  onAddName: () => void;
  onSupport: () => void;
  onBack: () => void;
};

const trips: TripType[] = ['One Way', 'Round Trip'];

export function CreateBookingScreen({ account, form, setForm, busy, onPost, onAddName, onSupport, onBack }: Props) {
  const set = (change: Partial<BookingForm>) => setForm({ ...form, ...change });
  const round = form.trip === 'Round Trip';
  const now = new Date();

  const changeTrip = (trip: TripType) =>
    set(trip === 'One Way' ? { trip, returnDate: '', returnTime: '' } : { trip });

  const post = () => {
    const problem = problemWith(form);
    if (problem) {
      Alert.alert(problem.title, problem.text);
    } else if (!account.name) {
      Alert.alert('Add your name', 'We need your name for the booking. What you entered here stays.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Add Name', onPress: onAddName },
      ]);
    } else {
      onPost();
    }
  };

  const header = (
    <Header
      title="Create Booking"
      onBack={onBack}
      onSupport={onSupport}
    />
  );
  // The database checks this too.
  if (account.role !== 'customer') {
    return (
      <>
        {header}
        <View style={[styles.card, s.notAllowed]}>
          <Icon name="information" size={34} />
          <Text style={[s.vehicleName, { lineHeight: 22 }]}>Only customers can create a booking.</Text>
        </View>
      </>
    );
  }

  return (
    <>
      {header}
      <Segment options={trips} value={form.trip} onChange={changeTrip} />
      <Text style={[styles.sectionTitle, { marginBottom: 12 }]}>Select Vehicle Type</Text>
      <View style={[styles.card, s.group]}>
        {vehicles.map(({ id, name }, i) => (
          <Pressable
            key={id}
            accessibilityRole="radio"
            accessibilityLabel={name}
            accessibilityState={{ checked: form.vehicle === id }}
            onPress={() => set({ vehicle: id })}
            style={[s.vehicle, i > 0 && s.line]}
          >
            <Icon name={id === 'bus' || id === 'force_traveller' ? 'car-estate' : 'car-side'} size={33} />
            <Text style={s.vehicleName}>{name}</Text>
            <View style={[styles.round, s.radio, form.vehicle === id && { borderColor: C.orange }]}>
              {form.vehicle === id && <View style={[styles.round, s.radioDot]} />}
            </View>
          </Pressable>
        ))}
      </View>
      <View style={[styles.card, { marginTop: 16 }]}>
        <Field
          label="Pickup Location"
          value={form.pickup}
          onChangeText={(pickup) => set({ pickup })}
          placeholder="Enter pickup location"
        />
        <View style={[s.line, { marginHorizontal: 14 }]} />
        <Field
          label="Drop Location"
          value={form.drop}
          onChangeText={(drop) => set({ drop })}
          placeholder="Enter drop location"
        />
      </View>
      {round && <Text style={s.whenLabel}>Pickup</Text>}
      <View style={[s.when, round && { marginTop: 8 }]}>
        <DateTimeField
          mode="date"
          label="Select Date"
          value={form.date}
          onChange={(date) => set({ date })}
          earliest={now}
          latest={oneYearFrom(now)}
        />
        <DateTimeField mode="time" label="Select Time" value={form.time} onChange={(time) => set({ time })} />
      </View>
      {round && (
        <>
          <Text style={s.whenLabel}>Return</Text>
          <View style={[s.when, { marginTop: 8 }]}>
            <DateTimeField
              mode="date"
              label="Return Date"
              value={form.returnDate}
              onChange={(returnDate) => set({ returnDate })}
              earliest={form.date ? fromIndianTime(form.date, '00:00') : now}
            />
            <DateTimeField
              mode="time"
              label="Return Time"
              value={form.returnTime}
              onChange={(returnTime) => set({ returnTime })}
            />
          </View>
        </>
      )}
      <FormField label="Customer Name" value={account.name ?? ''} placeholder="Not added yet" locked />
      <FormField label="Mobile Number" value={toMobileNumber(account.phone ?? '')} locked />
      <FormField
        label="Notes (optional)"
        value={form.notes}
        onChangeText={(notes) => set({ notes })}
        placeholder="Anything we should know"
        maxLength={500}
      />
      <Button title={busy ? 'Posting...' : 'Post Booking'} arrow={!busy} onPress={post} />
    </>
  );
}

const s = StyleSheet.create({
  group: { paddingHorizontal: 14 },
  line: { borderTopWidth: 1, borderTopColor: C.border },
  vehicle: { height: 43, flexDirection: 'row', alignItems: 'center', gap: 18 },
  vehicleName: { flex: 1, fontFamily: F.medium, fontSize: 15.5, color: C.text },
  radio: { width: 21, height: 21, borderWidth: 2, borderColor: '#BDBCC4' },
  radioDot: { width: 11, height: 11, backgroundColor: C.orange },
  when: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 14 },
  whenLabel: { fontFamily: F.semi, fontSize: 14.5, color: C.text, marginTop: 14, marginLeft: 4 },
  notAllowed: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, marginTop: 10 },
});
