import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { onChange } from '../api/live';
import { loadOpenBookings } from '../api/market';
import { Button } from '../components/Button';
import { FormField } from '../components/FormField';
import { Header } from '../components/Header';
import { Notice } from '../components/Notice';
import { Segment } from '../components/Segment';
import { momentText, rupees, shortPlace } from '../data/bookingRules';
import { useEvery, usePages } from '../data/useLoad';
import { vehicleName } from '../data/vehicles';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { OpenBooking } from '../types';

const tabs = ['Open Bookings', 'My Offers'] as const;

// For drivers: the bookings that wait for a driver with their type of car.
export function OpenBookingsScreen({ onOpen }: { onOpen: (bookingId: string) => void }) {
  const [tab, setTab] = useState<(typeof tabs)[number]>('Open Bookings');
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearch(text), 400);
    return () => clearTimeout(timer);
  }, [text]);
  const mine = tab === 'My Offers';
  const list = usePages((last?: OpenBooking) => loadOpenBookings(search, mine, last?.number), `${tab} ${search}`);
  useEffect(() => onChange('notifications', undefined, () => void list.again(true)), []);
  useEvery(30, () => void list.again(true));
  const more = async () => {
    const problem = await list.loadMore();
    if (problem) Alert.alert('Could not load more', problem);
  };
  return (
    <>
      <Header title="Find Trips" />
      <Segment options={tabs} value={tab} onChange={setTab} />
      <FormField label="Search" value={text} onChangeText={setText} placeholder="Pickup or drop place" />
      <Notice
        problem={list.problem}
        loading={!list.items}
        onRetry={() => void list.again()}
        empty={
          list.items?.length === 0 &&
          (search.trim()
            ? 'No booking found.'
            : mine
              ? 'You have no open offers.'
              : 'No open booking for your car now. You get a message when there is a new one.')
        }
      />
      {list.items?.map((b) => (
        <Pressable
          key={b.id}
          accessibilityRole="button"
          accessibilityLabel={`Booking ${b.number}, ${b.from} to ${b.to}`}
          style={({ pressed }) => [styles.card, s.card, pressed && { backgroundColor: C.raised }]}
          onPress={() => onOpen(b.id)}
        >
          <View style={s.line}>
            <Text style={s.when}>{momentText(b.pickupAt)}</Text>
            <Text style={styles.muted}>ID:{b.number}</Text>
          </View>
          <Text style={s.to}>{shortPlace(b.to)}</Text>
          <Text style={styles.muted}>from {shortPlace(b.from)}</Text>
          <View style={[s.line, { marginTop: 10 }]}>
            <Text style={[styles.muted, { flexShrink: 1 }]}>
              {vehicleName(b.vehicle)}, {b.trip}
            </Text>
            <Text style={s.offer}>
              {b.myPrice !== null
                ? `Your offer ${rupees(b.myPrice)}`
                : b.offers === 0
                  ? 'No offers yet'
                  : b.offers === 1
                    ? '1 offer'
                    : `${b.offers} offers`}
            </Text>
          </View>
        </Pressable>
      ))}
      {list.more && <Button title={list.adding ? 'Loading...' : 'Load More'} onPress={() => void more()} />}
    </>
  );
}

const s = StyleSheet.create({
  card: { padding: 18, marginTop: 12 },
  line: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  when: { fontFamily: F.medium, fontSize: 13.5, color: C.gold },
  to: { fontFamily: F.semi, fontSize: 19, lineHeight: 26, letterSpacing: -0.4, color: C.text, marginTop: 6 },
  offer: { fontFamily: F.semi, fontSize: 13.5, color: C.teal },
});
