import { useEffect, useState, type ReactNode } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
import { confirmBooking, loadAdminBookings, loadAdminDashboard } from '../api/admin';
import { needsCode } from '../auth/codes';
import { CodeForm, CodeSheet } from '../components/CodePrompt';
import { Header } from '../components/Header';
import { Icon, type IconName } from '../components/Icon';
import { Notice } from '../components/Notice';
import { Status } from '../components/Status';
import { useBack } from '../components/useBack';
import {
  allStatuses,
  momentText,
  noFilter,
  rupees,
  shortPlace,
  statusColor,
  statusLabel,
} from '../data/bookingRules';
import { CodeContext, confirm, useAction } from '../data/useAction';
import { useEvery, useLoad } from '../data/useLoad';
import { vehicleName } from '../data/vehicles';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Account, AdminBooking, BookingFilter, BookingStatus } from '../types';
import { AdminBookingDetails, amountOf } from './admin/AdminBookingDetails';
import { AdminBookings } from './admin/AdminBookings';
import { AdminPayments } from './admin/AdminPayments';
import { AdminPeople, type PeopleTab } from './admin/AdminPeople';
import { AdminReports } from './admin/AdminReports';
import { AdminSettings } from './admin/AdminSettings';
import { ConversationScreen } from './ConversationScreen';
import { DriversScreen } from './DriversScreen';
import { VehiclesScreen } from './VehiclesScreen';

type Props = {
  account: Account;
  // What to open at once, for example from a notification.
  first?: { name: 'Booking' | 'Chat'; id: string };
  onBack: () => void;
  onLogout: () => void;
};
type Section = 'Dashboard' | 'Bookings' | 'Users' | 'Drivers' | 'Vehicles' | 'Payments' | 'Reports' | 'Settings';
type Page =
  | { name: Exclude<Section, 'Users'> }
  | { name: 'Users'; tab: PeopleTab }
  | { name: 'Booking' | 'Chat'; id: string };

const menu: { icon: IconName; label: Exclude<Section, 'Dashboard'> }[] = [
  { icon: 'clipboard-text-outline', label: 'Bookings' },
  { icon: 'account-multiple-outline', label: 'Users' },
  { icon: 'account-tie-hat-outline', label: 'Drivers' },
  { icon: 'car-outline', label: 'Vehicles' },
  { icon: 'wallet-outline', label: 'Payments' },
  { icon: 'chart-bar', label: 'Reports' },
  { icon: 'cog-outline', label: 'Settings' },
];
// Bookings without a fare that are shown at once.
const PENDING = 3;

// Opens only after the second step. This only decides what is shown: the database checks the code with every request.
export function AdminScreen({ account, first, onBack, onLogout }: Props) {
  const [gate, setGate] = useState<'code' | 'open' | null>(null);
  // Work that waits for a new code.
  const [waiting, setWaiting] = useState<(() => void) | null>(null);
  const [pages, setPages] = useState<Page[]>(first ? [first] : []);
  const [filter, setFilter] = useState<BookingFilter>(noFilter);
  const page = pages.at(-1);
  const open = (next: Page) => setPages((now) => [...now, next]);
  const back = () => setPages((now) => now.slice(0, -1));

  // Again with each page, because a code does not count for ever.
  useEffect(() => {
    let current = true;
    needsCode().then(
      (needed) => current && setGate(needed ? 'code' : 'open'),
      () => current && setGate('code'),
    );
    return () => void (current = false);
  }, [pages.length]);

  if (gate !== 'open') {
    return (
      <Gate onBack={onBack}>
        {gate === null ? (
          <Notice problem={null} loading onRetry={() => undefined} />
        ) : (
          <>
            <Text style={[styles.muted, { marginTop: 12, lineHeight: 21 }]}>
              The admin panel opens only with a code from the authenticator app that belongs to this account.
            </Text>
            <CodeForm onDone={() => setGate('open')} />
          </>
        )}
      </Gate>
    );
  }

  const choose = (label: Section | 'Logout') => {
    if (label === 'Logout') onLogout();
    else if (label === 'Users') open({ name: 'Users', tab: 'People' });
    else if (label !== 'Dashboard') {
      if (label === 'Bookings') setFilter(noFilter);
      open({ name: label });
    }
  };
  const showBookings = (statuses: BookingFilter['statuses']) => {
    setFilter({ ...noFilter, statuses });
    open({ name: 'Bookings' });
  };
  const onChat = (id: string) => open({ name: 'Chat', id });

  return (
    <CodeContext.Provider value={{ again: (work) => setWaiting(() => work), refused: () => setGate('code') }}>
      {!page || page.name === 'Dashboard' ? (
        <Dashboard
          onChoose={choose}
          onBookings={showBookings}
          onApplications={() => open({ name: 'Users', tab: 'Suppliers' })}
          onOpen={(id) => open({ name: 'Booking', id })}
          onBack={onBack}
        />
      ) : (
        <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior="padding">
          {page.name === 'Chat' ? (
            <ConversationScreen account={account} chatId={page.id} onBack={back} />
          ) : (
            <ScrollView
              key={pages.length}
              contentContainerStyle={[styles.content, { paddingBottom: 36 }]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              {page.name === 'Bookings' && (
                <AdminBookings
                  filter={filter}
                  setFilter={setFilter}
                  onOpen={(id) => open({ name: 'Booking', id })}
                  onBack={back}
                />
              )}
              {page.name === 'Booking' && <AdminBookingDetails id={page.id} onChat={onChat} onBack={back} />}
              {page.name === 'Users' && (
                <AdminPeople me={account.id} first={page.tab} onChat={onChat} onBack={back} />
              )}
              {page.name === 'Drivers' && <DriversScreen onBack={back} />}
              {page.name === 'Vehicles' && <VehiclesScreen onBack={back} />}
              {page.name === 'Payments' && <AdminPayments onBack={back} />}
              {page.name === 'Reports' && <AdminReports onBack={back} />}
              {page.name === 'Settings' && <AdminSettings onBack={back} />}
            </ScrollView>
          )}
        </KeyboardAvoidingView>
      )}
      {waiting && (
        <CodeSheet
          onClose={() => setWaiting(null)}
          onDone={() => {
            setWaiting(null);
            waiting();
          }}
        />
      )}
    </CodeContext.Provider>
  );
}

function Gate({ children, onBack }: { children: ReactNode; onBack: () => void }) {
  useBack(onBack);
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior="padding">
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Header title="Admin Panel" onBack={onBack} />
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

type DashboardProps = {
  onChoose: (label: Section | 'Logout') => void;
  onBookings: (statuses: BookingFilter['statuses']) => void;
  onApplications: () => void;
  onOpen: (bookingId: string) => void;
  onBack: () => void;
};

function Dashboard({ onChoose, onBookings, onApplications, onOpen, onBack }: DashboardProps) {
  useBack(onBack);
  const load = useLoad(async () => {
    const [numbers, pending, latest] = await Promise.all([
      loadAdminDashboard(),
      loadAdminBookings({ ...noFilter, statuses: ['pending'] }, { size: PENDING }),
      loadAdminBookings(noFilter, { size: 3 }),
    ]);
    return { numbers, pending: pending.bookings, latest: latest.bookings };
  });
  useEvery(60, () => void load.again(true));
  const numbers = load.data?.numbers;
  const waiting = numbers?.statuses.pending ?? 0;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.bg }} behavior="padding">
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: 36 }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Header title="Admin Panel" onBack={onBack} />
        {!numbers && <Notice problem={load.problem} loading={load.loading} onRetry={() => void load.again()} />}
        {numbers && load.data && (
          <>
            <Text style={[styles.headline, { marginTop: 8 }]}>
              {waiting === 0
                ? 'No booking needs a fare'
                : waiting === 1
                  ? '1 booking needs a fare'
                  : `${waiting} bookings need a fare`}
            </Text>
            <Running statuses={numbers.statuses} onBookings={onBookings} />
            {load.data.pending.map((booking) => (
              <PendingBooking
                key={booking.id}
                booking={booking}
                onOpen={() => onOpen(booking.id)}
                onDone={() => void load.again(true)}
              />
            ))}
            {waiting > load.data.pending.length && (
              <Pressable accessibilityRole="button" style={s.all} onPress={() => onBookings(['pending'])}>
                <Text style={styles.link}>See all {waiting}</Text>
              </Pressable>
            )}
          </>
        )}

        <View style={s.tiles}>
          {menu.map(({ icon, label }) => (
            <Pressable
              key={label}
              accessibilityRole="button"
              accessibilityLabel={label}
              style={({ pressed }) => [s.tile, pressed && { backgroundColor: C.surface }]}
              onPress={() => onChoose(label)}
            >
              <Icon name={icon} size={23} />
              <Text style={s.tileText}>{label}</Text>
            </Pressable>
          ))}
        </View>

        {numbers && load.data && (
          <>
            <View style={{ flexDirection: 'row', gap: 12, marginTop: 24 }}>
              <Total value={String(numbers.total)} label="Total Bookings" />
              <Total value={rupees(numbers.received)} label="Money Received" />
            </View>
            <View style={[styles.card, s.card]}>
              <Text style={styles.sectionTitle}>Bookings Overview</Text>
              <Chart months={numbers.months} />
            </View>
            <View style={[styles.card, s.card]}>
              <Text style={styles.sectionTitle}>Today</Text>
              <Count label="New bookings" value={numbers.posted_today} />
              <Count label="Pickups" value={numbers.pickups_today} />
            </View>
            <View style={[styles.card, s.card]}>
              <Text style={styles.sectionTitle}>By Status</Text>
              {allStatuses.map((status) => (
                <Count
                  key={status}
                  label={statusLabel[status]}
                  value={numbers.statuses[status]}
                  onPress={() => onBookings([status])}
                />
              ))}
            </View>
            <View style={[styles.card, s.card]}>
              <Text style={styles.sectionTitle}>People</Text>
              <Count label="Customers" value={numbers.customers} />
              <Count label="Active suppliers" value={numbers.suppliers} />
              <Count label="Active drivers" value={numbers.drivers} />
              <Count label="Applications" value={numbers.applications} onPress={onApplications} />
            </View>
            <View style={styles.sectionRow}>
              <Text style={styles.sectionTitle}>Recent Bookings</Text>
              <Pressable accessibilityRole="button" hitSlop={12} onPress={() => onChoose('Bookings')}>
                <Text style={styles.link}>View All</Text>
              </Pressable>
            </View>
            {load.data.latest.length === 0 && <Text style={styles.muted}>No bookings yet</Text>}
            {load.data.latest.map((booking) => (
              <Pressable
                key={booking.id}
                accessibilityRole="button"
                style={s.recent}
                onPress={() => onOpen(booking.id)}
              >
                <View style={s.recentTop}>
                  <Status booking={booking} />
                  <Text style={styles.muted}>ID:{booking.number}</Text>
                </View>
                <Text style={s.place}>{shortPlace(booking.to)}</Text>
                <Text style={styles.muted}>from {shortPlace(booking.from)}</Text>
              </Pressable>
            ))}
          </>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Logout"
          style={s.logout}
          onPress={() => onChoose('Logout')}
        >
          <Icon name="logout" size={21} color={C.coral} />
          <Text style={[s.tileText, { color: C.coral }]}>Logout</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const running: BookingStatus[] = ['pending', 'confirmed', 'assigned', 'on_trip'];

// The bookings that are not finished, as one bar with a part for each status.
type RunningProps = { statuses: Record<BookingStatus, number>; onBookings: DashboardProps['onBookings'] };
function Running({ statuses, onBookings }: RunningProps) {
  const parts = running.filter((status) => statuses[status] > 0);
  if (parts.length === 0) return null;
  return (
    <>
      <View style={s.parts}>
        {parts.map((status) => (
          <View
            key={status}
            style={[s.part, { flexGrow: statuses[status], backgroundColor: statusColor({ status }) }]}
          />
        ))}
      </View>
      <View style={s.names}>
        {parts.map((status) => (
          <Pressable key={status} accessibilityRole="button" hitSlop={8} style={s.name} onPress={() => onBookings([status])}>
            <View style={[s.dot, { backgroundColor: statusColor({ status }) }]} />
            <Text style={[s.nameText, { color: statusColor({ status }) }]}>
              {statuses[status]} {statusLabel[status]}
            </Text>
          </Pressable>
        ))}
      </View>
    </>
  );
}

// The fare is what a new booking waits for, so it can be set right here.
type PendingProps = { booking: AdminBooking; onOpen: () => void; onDone: () => void };
function PendingBooking({ booking, onOpen, onDone }: PendingProps) {
  const [fare, setFare] = useState('');
  const { busy, run } = useAction();
  const save = () => {
    const amount = amountOf(fare);
    if (!amount) return Alert.alert('Enter fare', 'Please enter the fare in rupees, for example 2500.');
    confirm('Confirm this booking?', `The customer sees the fare of ${rupees(amount)}.`, 'Confirm Booking', () =>
      void run('Not confirmed', () => confirmBooking(booking.id, amount), onDone),
    );
  };
  return (
    <View style={[styles.card, s.pending]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Booking ${booking.number}, ${booking.from} to ${booking.to}`}
        onPress={onOpen}
      >
        <Text style={s.place}>{shortPlace(booking.to)}</Text>
        <Text style={styles.muted}>
          from {shortPlace(booking.from)}, {momentText(booking.pickupAt)}, {vehicleName(booking.vehicle)}
        </Text>
      </Pressable>
      <View style={s.fareRow}>
        <View style={s.fare}>
          <Text style={s.rupee}>₹</Text>
          <TextInput
            accessibilityLabel={`Fare for booking ${booking.number}`}
            value={fare}
            onChangeText={setFare}
            editable={!busy}
            keyboardType="decimal-pad"
            placeholder="Enter fare"
            placeholderTextColor={C.muted}
            style={s.fareInput}
            onSubmitEditing={save}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Confirm booking ${booking.number}`}
          disabled={busy}
          style={({ pressed }) => [styles.round, s.confirm, (pressed || busy) && { backgroundColor: C.goldDark }]}
          onPress={save}
        >
          <Text style={s.confirmText}>{busy ? 'Saving...' : 'Confirm'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function Count({ label, value, onPress }: { label: string; value: number; onPress?: () => void }) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${label}: ${value}`}
      disabled={!onPress}
      style={s.count}
      onPress={onPress}
    >
      <Text style={s.countLabel}>{label}</Text>
      <Text style={s.countValue}>{value}</Text>
      <View style={{ width: 14 }}>{onPress && <Icon name="ion:chevron-forward" size={14} color={C.muted} />}</View>
    </Pressable>
  );
}

function Total({ value, label }: { value: string; label: string }) {
  return (
    <View style={[styles.card, s.total]}>
      <Text style={s.totalValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.muted}>{label}</Text>
    </View>
  );
}

const H = 170;
const BASE = 145;

function Chart({ months }: { months: { month: string; bookings: number }[] }) {
  const [width, setWidth] = useState(0);
  const left = 26;
  // Three equal steps up to a round number that is not below the best month.
  const most = Math.max(...months.map(({ bookings }) => bookings));
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].find((n) => n * 3 >= most) ?? Math.ceil(most / 3);
  const y = (n: number) => BASE - (n / (step * 3)) * (BASE - 8);
  const points = months.map((m, i) => ({
    ...m,
    x: left + (i * (width - left - 14)) / Math.max(1, months.length - 1),
    y: y(m.bookings),
  }));
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${p.x},${p.y}`).join(' ');
  return (
    <View
      style={{ height: H, marginTop: 14 }}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      accessible
      accessibilityLabel={months.map((m) => `${m.month}: ${m.bookings} bookings`).join(', ')}
    >
      {width > 0 && points.length > 0 && (
        <Svg width={width} height={H}>
          <Defs>
            <LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={C.gold} stopOpacity={0.38} />
              <Stop offset="1" stopColor={C.gold} stopOpacity={0.12} />
            </LinearGradient>
          </Defs>
          {[0, step, step * 2, step * 3].map((n) => (
            <Line key={n} x1={left} x2={width} y1={y(n)} y2={y(n)} stroke={C.line} strokeWidth={1} />
          ))}
          {[step, step * 2, step * 3].map((n) => (
            <SvgText key={n} x={left - 8} y={y(n) + 4} fontSize={10} fontFamily={F.regular} textAnchor="end" fill={C.muted}>
              {n}
            </SvgText>
          ))}
          {points.map((p) => (
            <Line key={p.month} x1={p.x} x2={p.x} y1={4} y2={BASE} stroke={C.line} strokeWidth={1} />
          ))}
          <Path d={`${line} L${points[points.length - 1].x},${BASE} L${points[0].x},${BASE} Z`} fill="url(#fill)" />
          <Path d={line} stroke={C.gold} strokeWidth={2.5} fill="none" />
          {points.map((p) => (
            <Circle key={p.month} cx={p.x} cy={p.y} r={5} fill={C.gold} />
          ))}
          {points.map((p) => (
            <SvgText key={p.month} x={p.x} y={H - 5} fontSize={12} fontFamily={F.regular} textAnchor="middle" fill={C.text}>
              {p.month}
            </SvgText>
          ))}
        </Svg>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  parts: { flexDirection: 'row', gap: 4, height: 14, marginTop: 20 },
  part: { flexBasis: 0, minWidth: 14, borderRadius: 7 },
  names: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18, rowGap: 8, marginTop: 12, marginBottom: 12 },
  name: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  nameText: { fontFamily: F.medium, fontSize: 13 },
  pending: { padding: 18, marginTop: 12, borderRadius: 28 },
  place: { fontFamily: F.semi, fontSize: 18, lineHeight: 25, letterSpacing: -0.4, color: C.text },
  fareRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  fare: {
    flex: 1,
    minWidth: 0,
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    borderRadius: 25,
    backgroundColor: C.bg,
  },
  rupee: { fontFamily: F.semi, fontSize: 17, color: C.text },
  fareInput: { flex: 1, minWidth: 0, height: '100%', padding: 0, fontFamily: F.medium, fontSize: 15, color: C.text },
  confirm: { height: 50, paddingHorizontal: 20, backgroundColor: C.gold },
  confirmText: { fontFamily: F.semi, fontSize: 15, color: C.ink },
  all: { alignSelf: 'center', padding: 14 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 20 },
  tile: {
    flexGrow: 1,
    flexBasis: '40%',
    minHeight: 68,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: C.line,
  },
  tileText: { fontFamily: F.semi, fontSize: 14.5, color: C.text },
  card: { marginTop: 12, padding: 18 },
  total: { flex: 1, padding: 18 },
  totalValue: { fontFamily: F.bold, fontSize: 23, letterSpacing: -0.7, color: C.text },
  count: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  countLabel: { flex: 1, fontFamily: F.regular, fontSize: 14, color: C.muted },
  countValue: { fontFamily: F.semi, fontSize: 15, color: C.text },
  recent: { paddingVertical: 16, borderTopWidth: 1, borderTopColor: C.line },
  recentTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  logout: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 60, marginTop: 12 },
});
