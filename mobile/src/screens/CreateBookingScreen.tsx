import { Alert, Image, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { Button } from '../components/Button';
import { ChooseVehicle } from '../components/ChooseVehicle';
import { DateTimeField } from '../components/DateTimeField';
import { FormField } from '../components/FormField';
import { Header } from '../components/Header';
import { Icon, type IconName } from '../components/Icon';
import { RoadDot, RoadLine } from '../components/RoadLine';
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

  const header = <Header title="New trip" onBack={onBack} onSupport={onSupport} />;
  // The database checks this too.
  if (account.role !== 'customer') {
    return (
      <>
        {header}
        <View style={[styles.card, s.notAllowed]}>
          <Icon name="information" size={34} />
          <Text style={s.notAllowedText}>Only customers can create a booking.</Text>
        </View>
      </>
    );
  }

  return (
    <>
      {header}
      <Segment options={trips} value={form.trip} onChange={changeTrip} />
      <View style={s.route}>
        <View style={s.road}>
          <RoadDot color={C.text} full={false} />
          <RoadLine />
          <RoadDot />
        </View>
        <View style={{ flex: 1 }}>
          <Place
            label="Pickup Location"
            value={form.pickup}
            onChangeText={(pickup) => set({ pickup })}
            placeholder="Where from?"
          />
          <View style={s.line} />
          <Place
            label="Drop Location"
            value={form.drop}
            onChangeText={(drop) => set({ drop })}
            placeholder="Where to?"
          />
        </View>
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
      <VehicleCard value={form.vehicle} onChange={(vehicle) => set({ vehicle })} />
      <FormField label="Customer Name" value={account.name ?? ''} placeholder="Not added yet" locked />
      <FormField label="Mobile Number" value={toMobileNumber(account.phone ?? '')} locked />
      <FormField
        label="Notes (optional)"
        value={form.notes}
        onChangeText={(notes) => set({ notes })}
        placeholder="Anything we should know"
        maxLength={500}
      />
      <Text style={[styles.muted, { textAlign: 'center', marginTop: 20 }]}>Drivers send you their price. You choose one.</Text>
      <Button title={busy ? 'Posting...' : 'Post Booking'} arrow={!busy} onPress={post} />
    </>
  );
}

function Place({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={s.place}>
      <Text style={styles.muted}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={C.muted} style={s.placeInput} {...props} />
    </View>
  );
}

// The vehicle types one by one, with arrows, and all of them by name below.
function VehicleCard({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const chosen = vehicles.findIndex(({ id }) => id === value);
  const move = (by: number) => onChange(vehicles[(chosen + by + vehicles.length) % vehicles.length].id);
  const isCar = chosen < 0 || value === 'sedan';
  return (
    <>
      <View style={[styles.card, s.vehicle]}>
        <Text style={s.vehicleName}>{chosen < 0 ? 'Choose your vehicle' : vehicles[chosen].name}</Text>
        <Text style={styles.muted}>
          {chosen < 0 ? `${vehicles.length} vehicle types` : `${chosen + 1} of ${vehicles.length} vehicle types`}
        </Text>
        <View style={s.picture}>
          {isCar ? (
            <Image source={require('../../assets/app/car.png')} style={s.car} resizeMode="contain" />
          ) : (
            <Icon name={drawings[value] ?? 'car-side'} size={128} color={C.text} />
          )}
        </View>
        <View style={s.arrows}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Previous vehicle"
            style={[styles.round, s.arrow]}
            onPress={() => move(chosen < 0 ? 0 : -1)}
          >
            <Icon name="ion:chevron-back" size={21} color={C.text} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Next vehicle"
            style={[styles.round, s.arrow]}
            onPress={() => move(1)}
          >
            <Icon name="ion:chevron-forward" size={21} color={C.text} />
          </Pressable>
        </View>
      </View>
      <View style={{ marginTop: 14 }}>
        <ChooseVehicle value={value} onChange={onChange} />
      </View>
    </>
  );
}

// There is a photo of the sedan only.
const drawings: Record<string, IconName> = {
  hatchback: 'car-hatchback',
  ertiga: 'car-estate',
  suv: 'car-estate',
  innova: 'car-estate',
  innova_crysta: 'car-estate',
  force_traveller: 'van-passenger',
  bus: 'bus-side',
};

const s = StyleSheet.create({
  route: { flexDirection: 'row', gap: 16, marginTop: 6 },
  road: { alignItems: 'center', paddingTop: 16, paddingBottom: 48 },
  line: { height: 1, backgroundColor: C.line },
  place: { paddingVertical: 10 },
  placeInput: { minHeight: 40, padding: 0, fontFamily: F.semi, fontSize: 20, letterSpacing: -0.4, color: C.text },
  when: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 8 },
  whenLabel: { fontFamily: F.semi, fontSize: 14, color: C.text, marginTop: 14, marginLeft: 4 },
  vehicle: { marginTop: 18, padding: 20, borderRadius: 30, overflow: 'hidden' },
  vehicleName: { fontFamily: F.semi, fontSize: 21, letterSpacing: -0.5, color: C.text },
  picture: { height: 136, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  car: { width: '86%', maxWidth: 360, height: 128 },
  arrows: { position: 'absolute', left: 12, right: 12, bottom: 12, flexDirection: 'row', justifyContent: 'space-between' },
  arrow: { width: 44, height: 44, backgroundColor: C.raised },
  notAllowed: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, marginTop: 10 },
  notAllowedText: { flex: 1, fontFamily: F.medium, fontSize: 15, lineHeight: 22, color: C.text },
});
