import type { ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { BookingRow } from '../components/BookingRow';
import { Icon, type IconName } from '../components/Icon';
import { SearchBar } from '../components/SearchBar';
import { isActive, momentText, nextTrip, shortPlace, statusLabel } from '../data/bookingRules';
import { vehicleName } from '../data/vehicles';
import { C, F } from '../theme/colors';
import { EDGE, styles } from '../theme/styles';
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
  // Shown below the trip, when there is something to do.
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
  // For drivers, who look for bookings.
  onFind?: () => void;
};

const quick: { icon: IconName; label: string; page: InfoPage }[] = [
  { icon: 'shield-check-outline', label: 'Rules', page: 'Rules & Regulations' },
  { icon: 'headset', label: 'Support', page: 'Help & Support' },
  { icon: 'play-circle-outline', label: 'Tutorials', page: 'App Tutorials' },
];
const SHOWN = 3;

export function MarketScreen(p: Props) {
  const { name, bookings, notice, search, setSearch, onSearch, onFilter, onOpen, onViewAll, onCreate } = p;
  const { stats, hasNews, onNotifications, onInfo, onAdmin, onFind, children } = p;
  const trip = nextTrip(bookings ?? []);
  return (
    <>
      <View style={s.hello}>
        <Image source={require('../../assets/app/logo-badge.png')} style={s.logo} />
        <Text style={s.name} numberOfLines={1}>
          {name ?? 'Welcome'}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={hasNews ? 'Notifications, new' : 'Notifications'}
          hitSlop={8}
          style={styles.roundButton}
          onPress={onNotifications}
        >
          <Icon name="ion:notifications-outline" size={21} color={C.text} />
          {hasNews && <View style={s.dot} />}
        </Pressable>
      </View>

      {trip ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Your trip to ${trip.to}, ${momentText(trip.pickupAt)}. See trip`}
          onPress={() => onOpen(trip)}
        >
          <Text style={s.when}>
            {trip.status === 'payment_due'
              ? trip.own
                ? 'Please pay for this trip'
                : 'Waiting for the payment'
              : trip.status === 'on_trip'
                ? 'On the road now'
                : momentText(trip.pickupAt)}
          </Text>
          <Text style={s.place} numberOfLines={3}>
            {shortPlace(trip.to)}
          </Text>
          <Text style={s.from}>from {shortPlace(trip.from)}</Text>
          <Car />
          <View style={s.driver}>
            <View style={{ flex: 1 }}>
              <Text style={s.driverName}>
                {trip.own && trip.status === 'pending'
                  ? trip.offers === 0
                    ? 'Waiting for offers'
                    : trip.offers === 1
                      ? '1 driver sent an offer'
                      : `${trip.offers} drivers sent offers`
                  : (driverOf(trip)?.name ?? statusLabel[trip.status])}
              </Text>
              <Text style={styles.muted}>
                {[driverOf(trip)?.car, vehicleName(trip.vehicle)].filter(Boolean).join(', ')}
              </Text>
            </View>
            <Text style={styles.link}>See trip</Text>
            <Icon name="ion:arrow-forward" size={18} />
          </View>
        </Pressable>
      ) : (
        <>
          <Text style={s.when}>Travel Safe, Travel Smart</Text>
          <Text style={s.place}>{onCreate ? 'Where do you\nwant to go?' : onAdmin ? 'Shri Shyam\nTaxi' : 'Find your\nnext trip'}</Text>
          <Car />
        </>
      )}

      {onCreate && <BigButton title="Book a new taxi" onPress={onCreate} />}
      {onFind && <BigButton title="Find open bookings" onPress={onFind} />}
      {onAdmin && <BigButton title="Open Admin Panel" onPress={onAdmin} />}
      {children && <View style={{ marginTop: 14 }}>{children}</View>}

      <View style={s.quickRow}>
        {quick.map(({ icon, label, page }) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={({ pressed }) => [styles.card, s.quick, pressed && { backgroundColor: C.raised }]}
            onPress={() => onInfo(page)}
          >
            <Icon name={icon} size={23} color={C.teal} />
            <Text style={s.quickText}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={s.stats}>
        {stats.map((stat, i) => (
          <View key={stat.label} style={[s.stat, i > 0 && s.statLine]}>
            <Text style={s.statNumber} numberOfLines={1} adjustsFontSizeToFit>
              {stat.value}
            </Text>
            <Text style={s.statLabel} numberOfLines={2}>
              {stat.label}
            </Text>
          </View>
        ))}
      </View>

      <View style={styles.sectionRow}>
        <Text style={styles.sectionTitle}>Recent Bookings</Text>
        <Pressable accessibilityRole="button" hitSlop={12} style={s.viewAll} onPress={onViewAll}>
          <Text style={styles.link}>View All</Text>
          <Icon name="ion:arrow-forward" size={16} />
        </Pressable>
      </View>
      <SearchBar
        value={search}
        onChangeText={setSearch}
        placeholder="Search by booking ID..."
        onSubmit={onSearch}
        onFilter={onFilter}
      />

      {notice}

      <View style={{ marginTop: 16 }}>
        {bookings?.slice(0, SHOWN).map((booking) => (
          <BookingRow key={booking.id} booking={booking} onOpen={onOpen} />
        ))}
      </View>
      {bookings?.length === 0 && (
        <Text style={[styles.muted, s.empty]}>
          {onAdmin ? 'You find all bookings in the admin panel.' : onFind ? 'No trips yet' : 'No bookings yet'}
        </Text>
      )}
    </>
  );
}

const driverOf = ({ driver, ...booking }: Booking) =>
  isActive(booking) && driver !== 'unknown' ? driver : null;

// The taxi on the road at night.
function Car() {
  return (
    <View style={s.scene}>
      <View style={s.road} />
      <View style={s.dashes}>
        {Array.from({ length: 60 }, (_, i) => (
          <View key={i} style={s.dash} />
        ))}
      </View>
      <Image source={require('../../assets/app/car-right.png')} style={s.car} resizeMode="contain" />
    </View>
  );
}

function BigButton({ title, onPress }: { title: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      style={({ pressed }) => [s.big, pressed && { backgroundColor: C.goldDark }]}
      onPress={onPress}
    >
      <Text style={s.bigText}>{title}</Text>
      <View style={[styles.round, s.bigGo]}>
        <Icon name="ion:arrow-forward" size={22} />
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  hello: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 10, paddingBottom: 22 },
  logo: { width: 44, height: 44, borderRadius: 22 },
  name: { flex: 1, fontFamily: F.medium, fontSize: 15, color: C.text },
  dot: {
    position: 'absolute',
    top: 9,
    right: 10,
    width: 11,
    height: 11,
    borderRadius: 6,
    backgroundColor: C.gold,
    borderWidth: 2,
    borderColor: C.bg,
  },
  when: { fontFamily: F.medium, fontSize: 15, color: C.gold },
  place: { fontFamily: F.bold, fontSize: 38, lineHeight: 45, letterSpacing: -1.5, color: C.text, marginTop: 4 },
  from: { fontFamily: F.regular, fontSize: 15, color: C.muted, marginTop: 8 },
  scene: { height: 172, marginTop: 14, marginHorizontal: -EDGE, justifyContent: 'flex-end', alignItems: 'center' },
  road: { position: 'absolute', left: 0, right: 0, bottom: 16, height: 44, backgroundColor: C.surface },
  dashes: { position: 'absolute', left: 0, right: 0, bottom: 37, flexDirection: 'row', gap: 6, overflow: 'hidden' },
  dash: { width: 9, height: 3, borderRadius: 1, flexShrink: 0, backgroundColor: C.gold },
  car: { width: '82%', maxWidth: 420, height: 160, marginLeft: 24 },
  driver: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 8, paddingBottom: 18 },
  driverName: { fontFamily: F.semi, fontSize: 16, lineHeight: 23, color: C.text },
  big: {
    minHeight: 66,
    borderRadius: 33,
    paddingLeft: 26,
    paddingRight: 9,
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: C.gold,
  },
  bigText: { fontFamily: F.semi, fontSize: 17, color: C.ink },
  bigGo: { width: 48, height: 48, backgroundColor: C.ink },
  quickRow: { flexDirection: 'row', gap: 12, marginTop: 14 },
  quick: {
    flex: 1,
    minHeight: 84,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 6,
  },
  quickText: { fontFamily: F.medium, fontSize: 14, color: C.text },
  stats: {
    flexDirection: 'row',
    marginTop: 22,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: C.line,
  },
  stat: { flex: 1, paddingHorizontal: 12 },
  statLine: { borderLeftWidth: 1, borderLeftColor: C.line },
  statNumber: { fontFamily: F.bold, fontSize: 23, letterSpacing: -0.7, color: C.text },
  statLabel: { fontFamily: F.regular, fontSize: 12, lineHeight: 17, color: C.muted, marginTop: 3 },
  viewAll: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  empty: { textAlign: 'center', marginTop: 8, marginBottom: 24 },
});
