import type { ReactNode } from 'react';
import { Alert, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { BookingRow } from '../components/BookingRow';
import { FilterSheet, StatusChips } from '../components/BookingFilters';
import { Button } from '../components/Button';
import { Header } from '../components/Header';
import { SearchBar } from '../components/SearchBar';
import { Segment } from '../components/Segment';
import { SmallButton } from '../components/SmallButton';
import { isFiltered, momentText, noFilter } from '../data/bookingRules';
import type { BookingList } from '../data/useBookings';
import { vehicleName } from '../data/vehicles';
import { C } from '../theme/colors';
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
  // Drivers have their trips, and perhaps bookings of their own from before.
  works: boolean;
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
  const { works, bookingTab, setBookingTab, onOpen, onChat, onCreate } = p;
  const { bookings, more, adding, loadMore } = list;
  const posted = bookingTab === 'Booking Posted';
  const all = !isFiltered(filter) && !filter.search.trim();

  return (
    <>
      <Header title="Bookings" />
      {works && <Segment options={tabs} value={bookingTab} onChange={setBookingTab} />}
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
        <BookingRow key={b.id} booking={b} onOpen={onOpen}>
          <View style={s.actions}>
            <SmallButton title="Chat" icon="ion:chatbubble-outline" color={C.raised} onPress={() => onChat(b)} />
            <SmallButton title="Share" icon="ion:share-social-outline" color={C.raised} onPress={() => void share(b)} />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="View Details"
              hitSlop={12}
              style={s.details}
              onPress={() => onOpen(b)}
            >
              <Text style={styles.link}>Details</Text>
            </Pressable>
          </View>
        </BookingRow>
      ))}
      {bookings?.length === 0 && (
        <>
          <Text style={[styles.muted, s.empty]}>
            {!all ? 'No booking found.' : posted ? 'No bookings yet' : 'Trips appear here when a customer chooses you.'}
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

const s = StyleSheet.create({
  // Below the text of the booking, beside its date.
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 14, marginLeft: 68 },
  details: { marginLeft: 'auto' },
  empty: { textAlign: 'center', marginTop: 32 },
});
