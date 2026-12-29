import { useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon, type IconName } from '../components/Icon';
import { Route } from '../components/Route';
import { SearchBar } from '../components/SearchBar';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Booking } from '../types';

type Props = {
  name: string | null;
  bookings: Booking[];
  search: string;
  setSearch: (text: string) => void;
};

const stats: { icon: IconName; value: string; label: string }[] = [
  { icon: 'car', value: '12', label: 'Active Bookings' },
  { icon: 'currency-inr', value: '₹48,000', label: 'Monthly Earnings' },
  { icon: 'car', value: '8', label: 'Vehicles' },
];
const quick: { icon: IconName; label: string }[] = [
  { icon: 'shield-check', label: 'Car\nInsurance' },
  { icon: 'play-box', label: 'Tutorial\nVideos' },
  { icon: 'scale-balance', label: 'Rules &\nRegulations' },
];
const statusColor: Record<string, string> = { Open: C.green, Ended: C.orange };
const later = (title: string) => Alert.alert(title, 'This section will be available in the full app.');

export function MarketScreen({ name, bookings, search, setSearch }: Props) {
  const [showAll, setShowAll] = useState(false);
  const text = search.trim().toLowerCase();
  const found = bookings.filter((b) =>
    [b.id, b.from, b.to].some((value) => value.toLowerCase().includes(text)),
  );
  const shown = showAll || text ? found : found.slice(0, 1);

  return (
    <>
      <View style={s.hello}>
        <View style={{ flex: 1, marginRight: 16 }}>
          <Text style={s.helloText}>Hello,</Text>
          <View style={{ flexDirection: 'row', alignItems: 'baseline' }}>
            <Text style={[s.helloName, { flexShrink: 1 }]} numberOfLines={1}>
              {name ?? 'Welcome'}
            </Text>
            <Text style={s.helloName}>{'\u00A0👋'}</Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Notifications"
          hitSlop={12}
          onPress={() => later('Notifications')}
        >
          <Icon name="ion:notifications-outline" size={28} color={C.navy} />
          <View style={s.dot} />
        </Pressable>
      </View>

      <View style={s.stats}>
        {stats.map((stat, i) => (
          <View key={stat.label} style={[s.stat, i > 0 && s.statLine]}>
            <Icon name={stat.icon} size={27} color={C.white} />
            <Text style={s.statNumber} numberOfLines={1} adjustsFontSizeToFit>
              {stat.value}
            </Text>
            <Text style={s.statLabel} numberOfLines={1} adjustsFontSizeToFit>
              {stat.label}
            </Text>
          </View>
        ))}
      </View>

      <SearchBar value={search} onChangeText={setSearch} placeholder="Search by booking ID..." />

      <View style={s.quickRow}>
        {quick.map(({ icon, label }) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            style={[styles.card, s.quick]}
            onPress={() => later(label.replace('\n', ' '))}
          >
            <Icon name={icon} size={42} />
            <Text style={s.quickText}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.sectionRow}>
        <Text style={styles.sectionTitle}>Popular Bookings</Text>
        <Pressable accessibilityRole="button" hitSlop={12} style={s.viewAll} onPress={() => setShowAll(!showAll)}>
          <Text style={styles.link}>{showAll ? 'Show Less' : 'View All'}</Text>
          {!showAll && <Icon name="ion:arrow-forward" size={16} />}
        </Pressable>
      </View>

      {shown.map((b) => (
        <Pressable
          key={b.id}
          accessibilityRole="button"
          style={[styles.card, s.booking]}
          onPress={() =>
            Alert.alert(
              'Booking details',
              `Booking ${b.id}\n${b.from} to ${b.to}\n${b.vehicle}\n${b.day} @ ${b.time}`,
            )
          }
        >
          <Image source={require('../../assets/app/car-right.png')} style={s.car} resizeMode="contain" />
          <View style={{ flex: 1 }}>
            <View style={[styles.pill, s.status, { backgroundColor: statusColor[b.status] ?? C.red }]}>
              <Text style={styles.pillText}>{b.status}</Text>
            </View>
            <Route from={b.from} to={b.to} />
            <View style={s.meta}>
              <Icon name={b.trip === 'One Way' ? 'arrow-right-circle-outline' : 'sync-circle'} size={18} />
              <Text style={s.metaText}>{b.trip}</Text>
              <View style={s.metaLine} />
              <Text style={s.metaText}>{b.vehicle}</Text>
            </View>
            <Text style={s.price}>{b.amount}</Text>
          </View>
        </Pressable>
      ))}
      {shown.length === 0 && <Text style={[styles.muted, s.empty]}>No booking found.</Text>}

      <Pressable
        accessibilityRole="button"
        style={s.banner}
        onPress={() => Alert.alert('Ride Securely', 'Reliable journeys, trusted travel.')}
      >
        <View style={s.shield}>
          <Icon name="shield" size={48} color="#FDB515" />
          <View style={s.shieldInside}>
            <Icon name="shield" size={38} color="#12A02B" />
          </View>
          <View style={s.shieldInside}>
            <Icon name="check-bold" size={19} color={C.white} />
          </View>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.bannerTitle}>Ride Securely</Text>
          <Text style={s.bannerSub} numberOfLines={1} adjustsFontSizeToFit>
            with Shri Shyam Taxi
          </Text>
        </View>
        <Image source={require('../../assets/app/car.png')} style={s.bannerCar} resizeMode="contain" />
        <View style={[styles.round, s.bannerGo]}>
          <Icon name="ion:chevron-forward" size={20} color={C.white} />
        </View>
      </Pressable>
    </>
  );
}

const s = StyleSheet.create({
  hello: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 10,
    paddingBottom: 16,
    paddingHorizontal: 3,
  },
  helloText: { fontFamily: F.semi, fontSize: 18, color: C.text, letterSpacing: -0.4 },
  helloName: { fontFamily: F.bold, fontSize: 20, color: C.text, letterSpacing: -0.5, marginTop: 2 },
  dot: {
    position: 'absolute',
    top: -3,
    right: -3,
    width: 13,
    height: 13,
    borderRadius: 7,
    backgroundColor: '#F40F0F',
    borderWidth: 1.5,
    borderColor: C.bg,
  },
  stats: {
    flexDirection: 'row',
    backgroundColor: C.orange,
    borderRadius: 20,
    paddingVertical: 14,
    marginBottom: 20,
  },
  stat: { flex: 1, alignItems: 'center', paddingHorizontal: 3 },
  statLine: { borderLeftWidth: 1, borderLeftColor: 'rgba(255, 255, 255, 0.55)' },
  statNumber: { fontFamily: F.semi, fontSize: 21, color: C.white, marginTop: 3, letterSpacing: -0.4 },
  statLabel: { fontFamily: F.medium, fontSize: 11.5, color: C.white, marginTop: 3 },
  quickRow: { flexDirection: 'row', gap: 12, marginTop: 20 },
  quick: { flex: 1, height: 126, alignItems: 'center', justifyContent: 'center', gap: 8 },
  quickText: { fontFamily: F.semi, fontSize: 14, lineHeight: 20, textAlign: 'center', color: C.text },
  viewAll: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  booking: { flexDirection: 'row', padding: 14, gap: 12, marginBottom: 12, alignItems: 'center' },
  car: { width: 104, height: 56 },
  status: { alignSelf: 'flex-start', marginBottom: 10 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 12 },
  metaText: { fontFamily: F.medium, fontSize: 13.5, color: C.muted },
  metaLine: { width: 1.5, height: 15, backgroundColor: C.orange, marginHorizontal: 7 },
  price: { fontFamily: F.bold, fontSize: 21, color: C.orange, textAlign: 'right', marginTop: 10 },
  empty: { textAlign: 'center', marginVertical: 24 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: C.navyDeep,
    borderRadius: 20,
    paddingHorizontal: 10,
    height: 100,
  },
  shield: { width: 46, height: 48, alignItems: 'center', justifyContent: 'center' },
  shieldInside: { position: 'absolute' },
  bannerTitle: { fontFamily: F.semi, fontSize: 17, color: C.white },
  bannerSub: { fontFamily: F.semi, fontSize: 13, color: C.white, marginTop: 5 },
  bannerCar: { width: 72, height: 34 },
  bannerGo: { width: 30, height: 30, backgroundColor: C.orange },
});
