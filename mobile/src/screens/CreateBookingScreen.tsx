import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Header } from '../components/Header';
import { Icon, type IconName } from '../components/Icon';
import { Segment } from '../components/Segment';
import { vehicles } from '../data/vehicles';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { TripType } from '../types';

type Props = {
  trip: TripType;
  setTrip: (trip: TripType) => void;
  vehicle: string;
  setVehicle: (vehicle: string) => void;
  pickup: string;
  setPickup: (pickup: string) => void;
  drop: string;
  setDrop: (drop: string) => void;
  date: string;
  setDate: (date: string) => void;
  time: string;
  setTime: (time: string) => void;
  onBack: () => void;
};

const trips: TripType[] = ['One Way', 'Round Trip'];

export function CreateBookingScreen(p: Props) {
  const post = () => {
    if (!p.vehicle) {
      Alert.alert('Select Vehicle Type', 'Please choose a vehicle first.');
      return;
    }
    Alert.alert(
      'Demo booking',
      `Your ${p.trip.toLowerCase()} ${p.vehicle} booking preview is ready. Real posting will be enabled after backend integration.`,
    );
  };

  return (
    <>
      <Header
        title="Create Booking"
        onBack={p.onBack}
        onSupport={() => Alert.alert('Shri Shyam Taxi', 'Support: 8433062980')}
      />
      <Segment options={trips} value={p.trip} onChange={p.setTrip} />
      <Text style={[styles.sectionTitle, { marginBottom: 12 }]}>Select Vehicle Type</Text>
      <View style={[styles.card, s.group]}>
        {vehicles.map((v, i) => (
          <Pressable
            key={v}
            accessibilityRole="radio"
            accessibilityState={{ checked: p.vehicle === v }}
            onPress={() => p.setVehicle(v)}
            style={[s.vehicle, i > 0 && s.line]}
          >
            <Icon name={v === 'Bus' || v === 'FORCE Traveller' ? 'car-estate' : 'car-side'} size={33} />
            <Text style={s.vehicleName}>{v}</Text>
            <View style={[styles.round, s.radio, p.vehicle === v && { borderColor: C.orange }]}>
              {p.vehicle === v && <View style={[styles.round, s.radioDot]} />}
            </View>
          </Pressable>
        ))}
      </View>
      <View style={[styles.card, { marginTop: 16 }]}>
        <Field
          label="Pickup Location"
          value={p.pickup}
          onChangeText={p.setPickup}
          placeholder="Enter pickup location"
        />
        <View style={[s.line, { marginHorizontal: 14 }]} />
        <Field label="Drop Location" value={p.drop} onChangeText={p.setDrop} placeholder="Enter drop location" />
      </View>
      <View style={s.when}>
        <When icon="calendar-month" label="Select Date" value={p.date} onChangeText={p.setDate} />
        <When icon="clock-time-four" label="Select Time" value={p.time} onChangeText={p.setTime} />
      </View>
      <Button title="Post Booking" arrow onPress={post} />
    </>
  );
}

function When(p: { icon: IconName; label: string; value: string; onChangeText: (text: string) => void }) {
  return (
    <View style={[styles.card, s.whenItem]}>
      <Icon name={p.icon} size={26} />
      <TextInput
        value={p.value}
        onChangeText={p.onChangeText}
        placeholder={p.label}
        placeholderTextColor={C.text}
        accessibilityLabel={p.label}
        style={s.whenText}
      />
    </View>
  );
}

const s = StyleSheet.create({
  group: { paddingHorizontal: 14 },
  line: { borderTopWidth: 1, borderTopColor: C.border },
  vehicle: { height: 43, flexDirection: 'row', alignItems: 'center', gap: 18 },
  vehicleName: { flex: 1, fontFamily: F.medium, fontSize: 15.5, color: C.text },
  radio: { width: 21, height: 21, borderWidth: 2, borderColor: '#BDBCC4' },
  radioDot: { width: 11, height: 11, backgroundColor: C.orange },
  when: { flexDirection: 'row', gap: 12, marginTop: 14 },
  whenItem: { flex: 1, height: 48, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14 },
  whenText: { flex: 1, minWidth: 0, height: '100%', padding: 0, fontFamily: F.semi, fontSize: 14.5, color: C.text },
});
