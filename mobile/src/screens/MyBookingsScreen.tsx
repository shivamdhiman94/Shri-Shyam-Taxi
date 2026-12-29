import type { ReactNode } from 'react';
import { Alert, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { AssignedDriver } from '../components/AssignedDriver';
import { FilterSheet, StatusChips } from '../components/BookingFilters';
import { Button } from '../components/Button';
import { Header } from '../components/Header';
import { Icon } from '../components/Icon';
import { Route } from '../components/Route';
import { SearchBar } from '../components/SearchBar';
import { Segment } from '../components/Segment';
import {
  dayText,
  isActive,
  isFiltered,
  momentText,
  noFilter,
  rupees,
  shortPlace,
  statusColor,
  statusLabel,
  timeText,
  toIndianTime,
} from '../data/bookingRules';
import type { BookingList } from '../data/useBookings';
import { vehicleName } from '../data/vehicles';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Booking, BookingFilter, BookingTab } from '../types';

type Props = {
  // The bookings of the open tab that match the filter, the newest first.
  list: BookingList;
  notice: ReactNode;
  filter: BookingFilter;
  setFilter: (filter: BookingFilter) => void;
  // The sheet with every filter is open.
  filtering: boolean;
  setFiltering: (open: boolean) => void;
  bookingTab: BookingTab;
  setBookingTab: (tab: BookingTab) => void;
  onOpen: (booking: Booking) => void;
  onChat: (booking: Booking) => void;
  // Missing for people who cannot book.
  onCreate?: () => void;
};

// The trip only: no names, numbers or fare.
const share = (b: Booking) =>
  Share.share({
    message:
      `Shri Shyam Taxi, booking ID ${b.number}\n${b.from} to ${b.to}\n${momentText(b.pickupAt)}\n` +
      `${b.trip}, ${vehicleName(b.vehicle)}`,
  }).catch(() => Alert.alert('Not shared', 'Please try again.'));

const tabs: BookingTab[] = ['Booking Posted', 'Booking Received'];

export function MyBookingsScreen(p: Props) {
  const { list, notice, filter, setFilter, filtering, setFiltering } = p;
  const { bookingTab, setBookingTab, onOpen, onChat, onCreate } = p;
  const { bookings, more, adding, loadMore } = list;
  const posted = bookingTab === 'Booking Posted';
  const all = !isFiltered(filter) && !filter.search.trim();

  return (
    <>
      <Header title="My Bookings" />
      <Segment options={tabs} value={bookingTab} onChange={setBookingTab} />
      <SearchBar
        value={filter.search}
        onChangeText={(search) => setFilter({ ...filter, search })}
        placeholder="Search ID or location..."
        onFilter={() => setFiltering(true)}
        filtered={isFiltered(filter)}
      />
      <StatusChips filter={filter} setFilter={setFilter} />
      {filtering && <FilterSheet filter={filter} setFilter={setFilter} onClose={() => setFiltering(false)} />}
      {notice && <View style={{ marginTop: 16 }}>{notice}</View>}
      {bookings?.map((b) => (
          <View key={b.id} style={[styles.card, s.booking]}>
            <Pressable accessibilityRole="button" onPress={() => onOpen(b)}>
              <View style={s.top}>
                <Text style={s.id}>ID:{b.number}</Text>
                <Text style={[s.id, { flex: 1, color: statusColor(b) }]}>{statusLabel[b.status]}</Text>
                <View style={[styles.pill, { backgroundColor: C.blueSoft }]}>
                  <Text style={[styles.pillText, { color: C.blue }]}>{b.trip}</Text>
                </View>
              </View>
              <Route from={shortPlace(b.from)} to={shortPlace(b.to)} />
              <View style={s.dates}>
                <When moment={b.pickupAt} />
                {b.returnAt && <When label="Return: " moment={b.returnAt} />}
              </View>
              <View style={s.meta}>
                <Text style={[s.when, { flex: 1, marginTop: 0 }]}>{vehicleName(b.vehicle)}</Text>
                {b.fare !== null && <Text style={s.fare}>{rupees(b.fare)}</Text>}
                {b.status === 'pending' && <Text style={styles.muted}>Fare after confirmation</Text>}
              </View>
              {isActive(b) && (
                <View style={{ marginBottom: 13 }}>
                  <AssignedDriver driver={b.driver} />
                </View>
              )}
            </Pressable>
            <View style={s.actions}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Share"
                hitSlop={12}
                style={s.share}
                onPress={() => void share(b)}
              >
                <Icon name="ion:arrow-forward" size={18} color="#C9C2BE" />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                style={[styles.pill, s.action, { backgroundColor: C.orange }]}
                onPress={() => onChat(b)}
              >
                <Icon name="ion:chatbubble-ellipses" size={18} color={C.white} />
                <Text style={styles.pillText}>Chat</Text>
              </Pressable>
              <Pressable accessibilityRole="button" hitSlop={12} style={s.details} onPress={() => onOpen(b)}>
                <Text style={styles.link}>View Details</Text>
              </Pressable>
            </View>
          </View>
        ))}
      {bookings?.length === 0 && (
        <>
          <Text style={[styles.muted, s.empty]}>
            {!all ? 'No booking found.' : posted ? 'No bookings yet' : 'Bookings assigned to you will appear here.'}
          </Text>
          {!all && <Button title="Show All Bookings" onPress={() => setFilter(noFilter)} />}
          {all && posted && onCreate && <Button title="Create Booking" onPress={onCreate} />}
        </>
      )}
      {bookings && more && (
        <Button title={adding ? 'Loading...' : 'Load More'} onPress={() => void loadMore()} />
      )}
    </>
  );
}

function When({ label, moment }: { label?: string; moment: Date }) {
  const { date, time } = toIndianTime(moment);
  return (
    <Text style={s.when}>
      {label}
      {dayText(date)} @ <Text style={{ color: C.red }}>{timeText(time)}</Text>
    </Text>
  );
}

const s = StyleSheet.create({
  booking: { padding: 16, paddingLeft: 18, marginTop: 16 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  id: { fontFamily: F.semi, fontSize: 14.5, color: C.text },
  when: { fontFamily: F.medium, fontSize: 14.5, color: C.text, marginTop: 4 },
  dates: { marginTop: 5, marginBottom: 8 },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginBottom: 13 },
  fare: { fontFamily: F.bold, fontSize: 15.5, color: C.greenDeep },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  share: { width: 24 },
  action: { gap: 9, height: 32 },
  details: { marginLeft: 'auto' },
  empty: { textAlign: 'center', marginTop: 32 },
});
