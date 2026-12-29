import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { loadAdminBookings } from '../../api/admin';
import { FilterSheet, StatusChips } from '../../components/BookingFilters';
import { Button } from '../../components/Button';
import { Header } from '../../components/Header';
import { Notice } from '../../components/Notice';
import { Route } from '../../components/Route';
import { SearchBar } from '../../components/SearchBar';
import { useBack } from '../../components/useBack';
import { isFiltered, momentText, rupees, shortPlace, statusColor, statusLabel } from '../../data/bookingRules';
import { usePages } from '../../data/useLoad';
import { C, F } from '../../theme/colors';
import { styles } from '../../theme/styles';
import type { AdminBooking, BookingFilter } from '../../types';

type Props = {
  filter: BookingFilter;
  setFilter: (filter: BookingFilter) => void;
  onOpen: (id: string) => void;
  onBack: () => void;
};

export function AdminBookings({ filter, setFilter, onOpen, onBack }: Props) {
  useBack(onBack);
  const [filtering, setFiltering] = useState(false);
  // What is searched for, once the person stops typing.
  const [search, setSearch] = useState(filter.search);
  useEffect(() => {
    const timer = setTimeout(() => setSearch(filter.search), 400);
    return () => clearTimeout(timer);
  }, [filter.search]);
  const asked = { ...filter, search };
  const list = usePages(async (last?: AdminBooking) => {
    const { bookings, more } = await loadAdminBookings(asked, { before: last?.number });
    return { items: bookings, more };
  }, JSON.stringify(asked));
  const more = async () => {
    const problem = await list.loadMore();
    if (problem) Alert.alert('Could not load more', problem);
  };

  return (
    <>
      <Header title="Bookings" onBack={onBack} />
      <SearchBar
        value={filter.search}
        onChangeText={(text) => setFilter({ ...filter, search: text })}
        placeholder="ID, name, number, place..."
        onFilter={() => setFiltering(true)}
        filtered={isFiltered(filter)}
      />
      <StatusChips filter={filter} setFilter={setFilter} />
      {filtering && <FilterSheet filter={filter} setFilter={setFilter} onClose={() => setFiltering(false)} />}
      <Notice
        problem={list.problem}
        loading={!list.items}
        onRetry={() => void list.again()}
        empty={list.items?.length === 0 && 'No booking found.'}
      />
      {list.items?.map((booking) => (
        <Pressable
          key={booking.id}
          accessibilityRole="button"
          style={[styles.card, s.card]}
          onPress={() => onOpen(booking.id)}
        >
          <View style={s.top}>
            <Text style={s.id}>ID:{booking.number}</Text>
            <Text style={[s.id, { color: statusColor(booking) }]}>
              {statusLabel[booking.status]}
            </Text>
          </View>
          <Route from={shortPlace(booking.from)} to={shortPlace(booking.to)} />
          <Text style={[styles.muted, { marginTop: 6 }]}>
            {momentText(booking.pickupAt)} • {booking.trip}
          </Text>
          <View style={[s.top, { marginTop: 6, marginBottom: 0 }]}>
            <Text style={[styles.muted, { flex: 1 }]} numberOfLines={1}>
              {booking.customer ?? booking.customerPhone ?? 'No name'}
            </Text>
            <Text style={s.fare}>{booking.fare === null ? 'No fare yet' : rupees(booking.fare)}</Text>
          </View>
          {booking.supplier && (
            <Text style={[styles.muted, { marginTop: 4 }]}>
              {[booking.supplier, booking.driver, booking.car].filter(Boolean).join(' • ')}
            </Text>
          )}
        </Pressable>
      ))}
      {list.more && <Button title={list.adding ? 'Loading...' : 'Load More'} onPress={() => void more()} />}
    </>
  );
}

const s = StyleSheet.create({
  card: { padding: 14, marginTop: 14 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 10 },
  id: { fontFamily: F.semi, fontSize: 14.5, color: C.text },
  fare: { fontFamily: F.bold, fontSize: 15, color: C.greenDeep },
});
