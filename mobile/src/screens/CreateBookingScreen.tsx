import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Header } from '../components/Header';
import { vehicles } from '../data/vehicles';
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
};

export function CreateBookingScreen({
  trip,
  setTrip,
  vehicle,
  setVehicle,
  pickup,
  setPickup,
  drop,
  setDrop,
  date,
  setDate,
  time,
  setTime,
}: Props) {
  return (
    <>
      <Header title="Create Booking" />
      <View style={styles.segment}>
        <TouchableOpacity
          onPress={() => setTrip('One Way')}
          style={[styles.segmentItem, trip === 'One Way' && styles.segmentActive]}
        >
          <Text style={[styles.segmentText, trip === 'One Way' && styles.segmentTextActive]}>One Way</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setTrip('Round Trip')}
          style={[styles.segmentItem, trip === 'Round Trip' && styles.segmentActive]}
        >
          <Text style={[styles.segmentText, trip === 'Round Trip' && styles.segmentTextActive]}>
            Round Trip
          </Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.sectionTitle}>Select Vehicle Type</Text>
      <View style={styles.vehicleList}>
        {vehicles.map((v) => (
          <TouchableOpacity key={v} onPress={() => setVehicle(v)} style={styles.vehicleItem}>
            <Text style={styles.vehicleIcon}>🚕</Text>
            <Text style={styles.vehicleName}>{v}</Text>
            <Text style={[styles.radio, vehicle === v && styles.radioSelected]}>
              {vehicle === v ? '●' : '○'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <Field
        label="Select Pickup Location"
        value={pickup}
        onChangeText={setPickup}
        placeholder="Enter pickup location"
      />
      <Field
        label="Select Drop Location"
        value={drop}
        onChangeText={setDrop}
        placeholder="Enter drop location"
      />
      <View style={styles.twoFields}>
        <View style={{ flex: 1 }}>
          <Field label="Select Date" value={date} onChangeText={setDate} placeholder="DD/MM/YYYY" />
        </View>
        <View style={{ flex: 1 }}>
          <Field label="Select Time" value={time} onChangeText={setTime} placeholder="HH:MM AM/PM" />
        </View>
      </View>
      <Button
        title="Post Booking →"
        onPress={() =>
          Alert.alert(
            'Demo booking',
            `Your ${trip.toLowerCase()} ${vehicle} booking preview is ready. Real posting will be enabled after backend integration.`,
          )
        }
      />
    </>
  );
}
