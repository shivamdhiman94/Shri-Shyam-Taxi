import type { ReactNode } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { AssignedDriver } from '../components/AssignedDriver';
import { Button } from '../components/Button';
import { Icon, type IconName } from '../components/Icon';
import { Route } from '../components/Route';
import { SearchBar } from '../components/SearchBar';
import { isActive, momentText, rupees, shortPlace, statusColor, statusLabel } from '../data/bookingRules';
import { vehicleName } from '../data/vehicles';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Booking } from '../types';
import type { InfoPage } from './InfoScreen';

export type Stat = { icon: IconName; value: string; label: string };
type Props = {
  name: string | null;
  stats: Stat[];
  // There are notifications that were not read yet.
  hasNews: boolean;
  onNotifications: () => void;
  onInfo: (page: InfoPage) => void;
  // Shown above everything else, when there is something to do.
  children?: ReactNode;
  // For admins, who find the bookings elsewhere.
  onAdmin?: () => void;
  // The person's own latest bookings, the newest first. Empty until they are loaded.
  bookings: Booking[] | null;
  // Shown above the bookings: that they are loading, or why they could not be loaded.
  notice: ReactNode;
  search: string;
  setSearch: (text: string) => void;
  // Search and filter open the full list.
  onSearch: () => void;
  onFilter: () => void;
  onOpen: (booking: Booking) => void;
  onViewAll: () => void;
  // Missing for people who cannot book.
  onCreate?: () => void;
};

const quick: { icon: IconName; label: string; page?: InfoPage }[] = [
  { icon: 'shield-check', label: 'Car\nInsurance' },
  { icon: 'play-box', label: 'Tutorial\nVideos', page: 'App Tutorials' },
  { icon: 'scale-balance', label: 'Rules &\nRegulations', page: 'Rules & Regulations' },
];
const later = (title: string) => Alert.alert(title, 'This is not available yet.');

export function MarketScreen(p: Props) {
  const { name, bookings, notice, search, setSearch, onSearch, onFilter, onOpen, onViewAll, onCreate } = p;
  const { stats, hasNews, onNotifications, onInfo, onAdmin, children } = p;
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
          accessibilityLabel={hasNews ? 'Notifications, new' : 'Notifications'}
          hitSlop={12}
          onPress={onNotifications}
        >
          <Icon name="ion:notifications-outline" size={28} color={C.navy} />
          {hasNews && <View style={s.dot} />}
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

      {children}

      <SearchBar
        value={search}
        onChangeText={setSearch}
        placeholder="Search by booking ID..."
        onSubmit={onSearch}
        onFilter={onFilter}
      />

      <View style={s.quickRow}>
        {quick.map(({ icon, label, page }) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            style={[styles.card, s.quick]}
            onPress={() => (page ? onInfo(page) : later(label.replace('\n', ' ')))}
          >
            <Icon name={icon} size={42} />
            <Text style={s.quickText}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.sectionRow}>
        <Text style={styles.sectionTitle}>Recent Bookings</Text>
        <Pressable accessibilityRole="button" hitSlop={12} style={s.viewAll} onPress={onViewAll}>
          <Text style={styles.link}>View All</Text>
          <Icon name="ion:arrow-forward" size={16} />
        </Pressable>
      </View>

      {notice}

      {bookings?.map((b) => (
        <Pressable
          key={b.id}
          accessibilityRole="button"
          style={[styles.card, s.booking]}
          onPress={() => onOpen(b)}
        >
          <Image source={require('../../assets/app/car-right.png')} style={s.car} resizeMode="contain" />
          <View style={{ flex: 1 }}>
            <View style={[styles.pill, s.status, { backgroundColor: statusColor(b) }]}>
              <Text style={styles.pillText}>{statusLabel[b.status]}</Text>
            </View>
            <Route from={shortPlace(b.from)} to={shortPlace(b.to)} />
            <View style={s.meta}>
              <Icon name={b.trip === 'One Way' ? 'arrow-right-circle-outline' : 'sync-circle'} size={18} />
              <Text style={s.metaText}>{b.trip}</Text>
              <View style={s.metaLine} />
              <Text style={s.metaText}>{vehicleName(b.vehicle)}</Text>
            </View>
            {b.fare !== null && <Text style={s.price}>{rupees(b.fare)}</Text>}
            {b.status === 'pending' && <Text style={[s.price, s.noPrice]}>Fare after confirmation</Text>}
            {isActive(b) && (
              <View style={{ marginTop: 10 }}>
                <AssignedDriver driver={b.driver} />
              </View>
            )}
          </View>
        </Pressable>
      ))}
      {bookings?.length === 0 && (
        <View style={s.empty}>
          <Text style={[styles.muted, { textAlign: 'center' }]}>
            {onAdmin ? 'You find all bookings in the admin panel.' : 'No bookings yet'}
          </Text>
          {onAdmin && <Button title="Open Admin Panel" onPress={onAdmin} />}
          {onCreate && <Button title="Create Booking" onPress={onCreate} />}
        </View>
      )}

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
  noPrice: { fontSize: 14.5 },
  empty: { marginTop: 12, marginBottom: 24 },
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
