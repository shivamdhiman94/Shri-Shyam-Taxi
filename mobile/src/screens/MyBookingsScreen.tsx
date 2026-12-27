import { Alert, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Button } from '../components/Button';
import { Header } from '../components/Header';
import { C } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Booking, BookingTab } from '../types';

type Props = {
  bookings: Booking[];
  bookingTab: BookingTab;
  setBookingTab: (tab: BookingTab) => void;
  onOpenChat: () => void;
};

export function MyBookingsScreen({ bookings, bookingTab, setBookingTab, onOpenChat }: Props) {
  return (
    <>
      <Header title="My Bookings" />
      <View style={styles.segment}>
        <TouchableOpacity
          onPress={() => setBookingTab('Booking Posted')}
          style={[styles.segmentItem, bookingTab === 'Booking Posted' && styles.segmentActive]}
        >
          <Text style={[styles.segmentText, bookingTab === 'Booking Posted' && styles.segmentTextActive]}>
            Booking Posted
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setBookingTab('Booking Received')}
          style={[styles.segmentItem, bookingTab === 'Booking Received' && styles.segmentActive]}
        >
          <Text style={[styles.segmentText, bookingTab === 'Booking Received' && styles.segmentTextActive]}>
            Booking Received
          </Text>
        </TouchableOpacity>
      </View>
      <View style={styles.searchRow}>
        <TextInput
          placeholder="⌕  Search by booking Id..."
          style={[styles.input, { flex: 1, marginBottom: 0 }]}
        />
        <TouchableOpacity style={styles.filter}>
          <Text>☷</Text>
        </TouchableOpacity>
      </View>
      {bookings.map((b) => (
        <View style={styles.bookingCard} key={b.id}>
          <View style={styles.cardTop}>
            <Text style={styles.muted}>ID: {b.id}</Text>
            <Text
              style={[
                styles.status,
                { color: b.status === 'Open' ? C.green : b.status === 'Ended' ? C.orange : C.red },
              ]}
            >
              {b.status}
            </Text>
          </View>
          <Text style={styles.route}>
            {b.from}
            {'  ···→  '}
            {b.to}
          </Text>
          <Text style={styles.cardMeta}>
            {b.time}
            {'  •  '}
            {b.trip}
          </Text>
          <Text style={styles.cardMeta}>
            🚘 {b.vehicle}
            {'     '}
            {b.amount}
          </Text>
          <View style={styles.actionRow}>
            <Button title="Chat" secondary onPress={onOpenChat} />
            <Button title="Share" onPress={() => Alert.alert('Share', 'Sharing will be connected later.')} />
          </View>
        </View>
      ))}
    </>
  );
}
