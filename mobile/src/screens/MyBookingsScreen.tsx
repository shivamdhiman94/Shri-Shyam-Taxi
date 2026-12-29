import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Header } from '../components/Header';
import { Icon } from '../components/Icon';
import { Route } from '../components/Route';
import { SearchBar } from '../components/SearchBar';
import { Segment } from '../components/Segment';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Booking, BookingTab } from '../types';

type Props = {
  bookings: Booking[];
  bookingTab: BookingTab;
  setBookingTab: (tab: BookingTab) => void;
  onOpenChat: () => void;
};

const tabs: BookingTab[] = ['Booking Posted', 'Booking Received'];
const statusColor: Record<string, string> = { Open: C.green, Ended: C.orange };

export function MyBookingsScreen({ bookings, bookingTab, setBookingTab, onOpenChat }: Props) {
  const [search, setSearch] = useState('');
  const shown = bookings.filter((b) => b.id.includes(search.trim()));

  return (
    <>
      <Header title="My Bookings" />
      <Segment options={tabs} value={bookingTab} onChange={setBookingTab} />
      <SearchBar value={search} onChangeText={setSearch} placeholder="Search by booking id..." />
      {shown.map((b) => (
        <View key={b.id} style={[styles.card, s.booking]}>
          <View style={s.top}>
            <Text style={s.id}>ID:{b.id}</Text>
            <Text style={[s.id, { flex: 1, color: statusColor[b.status] ?? C.red }]}>{b.status}</Text>
            <View style={[styles.pill, { backgroundColor: C.blueSoft }]}>
              <Text style={[styles.pillText, { color: C.blue }]}>{b.trip}</Text>
            </View>
          </View>
          <Route from={b.from} to={b.to} />
          <Text style={s.when}>
            {b.day} @ <Text style={{ color: C.red }}>{b.time}</Text>
          </Text>
          <View style={s.actions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Share"
              hitSlop={12}
              style={s.share}
              onPress={() => Alert.alert('Share', 'Sharing will be connected later.')}
            >
              <Icon name="ion:arrow-forward" size={18} color="#C9C2BE" />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              style={[styles.pill, s.action, { backgroundColor: C.greenDeep }]}
              onPress={() => Alert.alert('Drivers', 'The list of drivers will be available in the full app.')}
            >
              <View style={[styles.round, s.face]}>
                <Icon name="face-man" size={17} color="#2A1503" />
              </View>
              <Text style={styles.pillText}>{b.drivers} drivers</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              style={[styles.pill, s.action, { backgroundColor: C.orange }]}
              onPress={onOpenChat}
            >
              <Icon name="ion:chatbubble-ellipses" size={18} color={C.white} />
              <Text style={styles.pillText}>{b.unread} unread</Text>
            </Pressable>
          </View>
        </View>
      ))}
      {shown.length === 0 && <Text style={[styles.muted, s.empty]}>No booking found.</Text>}
    </>
  );
}

const s = StyleSheet.create({
  booking: { padding: 16, paddingLeft: 18, marginTop: 16 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  id: { fontFamily: F.semi, fontSize: 14.5, color: C.text },
  when: { fontFamily: F.medium, fontSize: 14.5, color: C.text, marginTop: 9, marginBottom: 13 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  share: { width: 24 },
  action: { gap: 9, height: 32 },
  face: { width: 21, height: 21, backgroundColor: '#FDA437' },
  empty: { textAlign: 'center', marginTop: 32 },
});
