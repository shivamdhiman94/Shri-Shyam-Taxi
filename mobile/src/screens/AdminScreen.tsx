import { useEffect, useState, type ReactNode } from 'react';
import { Image, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
import { loadAdminBookings, loadAdminDashboard } from '../api/admin';
import { needsCode } from '../auth/codes';
import { CodeForm, CodeSheet } from '../components/CodePrompt';
import { Header } from '../components/Header';
import { Icon, type IconName } from '../components/Icon';
import { Notice } from '../components/Notice';
import { useBack } from '../components/useBack';
import { allStatuses, noFilter, rupees, statusLabel } from '../data/bookingRules';
import { CodeContext } from '../data/useAction';
import { useEvery, useLoad } from '../data/useLoad';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Account, BookingFilter } from '../types';
import { AdminBookingDetails } from './admin/AdminBookingDetails';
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

const menu: { icon: IconName; label: Section | 'Logout' }[] = [
  { icon: 'home-city', label: 'Dashboard' },
  { icon: 'clipboard-text-outline', label: 'Bookings' },
  { icon: 'account-multiple', label: 'Users' },
  { icon: 'account-tie-hat-outline', label: 'Drivers' },
  { icon: 'car-outline', label: 'Vehicles' },
  { icon: 'wallet-outline', label: 'Payments' },
  { icon: 'chart-bar', label: 'Reports' },
  { icon: 'cog-outline', label: 'Settings' },
  { icon: 'logout', label: 'Logout' },
];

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
          name={account.name}
          onChoose={choose}
          onBookings={showBookings}
          onApplications={() => open({ name: 'Users', tab: 'Suppliers' })}
          onOpen={(id) => open({ name: 'Booking', id })}
          onBack={onBack}
        />
      ) : (
        <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.adminBg }} behavior="padding">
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
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: C.adminBg }} behavior="padding">
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Header title="Admin Panel" onBack={onBack} />
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

type DashboardProps = {
  name: string | null;
  onChoose: (label: Section | 'Logout') => void;
  onBookings: (statuses: BookingFilter['statuses']) => void;
  onApplications: () => void;
  onOpen: (bookingId: string) => void;
  onBack: () => void;
};

function Dashboard({ name, onChoose, onBookings, onApplications, onOpen, onBack }: DashboardProps) {
  useBack(onBack);
  const load = useLoad(async () => {
    const [numbers, { bookings }] = await Promise.all([loadAdminDashboard(), loadAdminBookings(noFilter, { size: 3 })]);
    return { numbers, bookings };
  });
  useEvery(60, () => void load.again(true));
  const numbers = load.data?.numbers;
  return (
    <View style={{ flex: 1, backgroundColor: C.adminBg }}>
      <View style={s.head}>
        <Image source={require('../../assets/app/logo-admin.png')} style={s.logo} resizeMode="contain" />
        <View style={{ flex: 1 }}>
          <Text style={s.brand}>Shri Shyam Taxi</Text>
          <Text style={s.sub}>Admin Panel</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close admin panel"
          style={[styles.round, s.avatar]}
          onPress={onBack}
        >
          <Text style={s.avatarText}>{name?.trim()[0]?.toUpperCase() ?? 'A'}</Text>
        </Pressable>
      </View>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <ScrollView style={s.bar} contentContainerStyle={{ paddingVertical: 12 }}>
          {menu.map((item, i) => (
            <Pressable
              key={item.label}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              style={[s.item, i === 0 && { backgroundColor: C.orange }]}
              onPress={() => onChoose(item.label)}
            >
              <Icon name={item.icon} size={19} color={C.white} />
              <Text style={s.itemText} numberOfLines={1} adjustsFontSizeToFit>
                {item.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={s.page}>
          <Text style={s.title}>Dashboard</Text>
          {!numbers && (
            <Notice problem={load.problem} loading={load.loading} onRetry={() => void load.again()} />
          )}
          {numbers && (
            <>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <Total icon="car" value={String(numbers.total)} label="Total Bookings" />
                <Total icon="currency-inr" value={rupees(numbers.received)} label="Money Received" />
              </View>
              <View style={[styles.card, s.chart]}>
                <Text style={s.cardTitle}>Bookings Overview</Text>
                <Chart months={numbers.months} />
              </View>
              <View style={[styles.card, s.numbers]}>
                <Text style={s.cardTitle}>Today</Text>
                <Count label="New bookings" value={numbers.posted_today} />
                <Count label="Pickups" value={numbers.pickups_today} />
              </View>
              <View style={[styles.card, s.numbers]}>
                <Text style={s.cardTitle}>By Status</Text>
                {allStatuses.map((status) => (
                  <Count
                    key={status}
                    label={statusLabel[status]}
                    value={numbers.statuses[status]}
                    onPress={() => onBookings([status])}
                  />
                ))}
              </View>
              <View style={[styles.card, s.numbers]}>
                <Text style={s.cardTitle}>People</Text>
                <Count label="Customers" value={numbers.customers} />
                <Count label="Active suppliers" value={numbers.suppliers} />
                <Count label="Active drivers" value={numbers.drivers} />
                <Count label="Applications" value={numbers.applications} onPress={onApplications} />
              </View>
            </>
          )}
          {load.data && (
            <>
              <View style={[styles.sectionRow, { marginTop: 20 }]}>
                <Text style={s.cardTitle}>Recent Bookings</Text>
                <Pressable
                  accessibilityRole="button"
                  hitSlop={12}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}
                  onPress={() => onChoose('Bookings')}
                >
                  <Text style={[styles.link, { fontSize: 12.5 }]}>View All</Text>
                  <Icon name="ion:arrow-forward" size={14} />
                </Pressable>
              </View>
              {load.data.bookings.length === 0 && <Text style={styles.muted}>No bookings yet</Text>}
              {load.data.bookings.map((booking) => (
                <Pressable
                  key={booking.id}
                  accessibilityRole="button"
                  style={[styles.card, s.recent]}
                  onPress={() => onOpen(booking.id)}
                >
                  <Image source={require('../../assets/app/car-right.png')} style={s.car} resizeMode="contain" />
                  <View style={{ flex: 1 }}>
                    <View style={s.recentTop}>
                      <Text style={s.recentId} numberOfLines={1}>
                        ID:{booking.number}
                      </Text>
                      <View style={s.confirmed}>
                        <Text style={s.confirmedText}>{statusLabel[booking.status]}</Text>
                      </View>
                    </View>
                    <Text style={s.recentRoute} numberOfLines={1}>
                      {booking.from} <Text style={{ color: C.orange }}>→</Text> {booking.to}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </>
          )}
        </ScrollView>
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

function Total({ icon, value, label }: { icon: IconName; value: string; label: string }) {
  return (
    <View style={[styles.card, s.total]}>
      <Icon name={icon} size={35} />
      <Text style={s.totalValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={s.totalLabel} numberOfLines={1} adjustsFontSizeToFit>
        {label}
      </Text>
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
              <Stop offset="0" stopColor={C.orange} stopOpacity={0.38} />
              <Stop offset="1" stopColor={C.orange} stopOpacity={0.12} />
            </LinearGradient>
          </Defs>
          {[0, step, step * 2, step * 3].map((n) => (
            <Line key={n} x1={left} x2={width} y1={y(n)} y2={y(n)} stroke="#EBE9F2" strokeWidth={1} />
          ))}
          {[step, step * 2, step * 3].map((n) => (
            <SvgText key={n} x={left - 8} y={y(n) + 4} fontSize={10} fontFamily={F.regular} textAnchor="end" fill="#8D90A6">
              {n}
            </SvgText>
          ))}
          {points.map((p) => (
            <Line key={p.month} x1={p.x} x2={p.x} y1={4} y2={BASE} stroke="#EBE9F2" strokeWidth={1} />
          ))}
          <Path d={`${line} L${points[points.length - 1].x},${BASE} L${points[0].x},${BASE} Z`} fill="url(#fill)" />
          <Path d={line} stroke={C.orange} strokeWidth={2.5} fill="none" />
          {points.map((p) => (
            <Circle key={p.month} cx={p.x} cy={p.y} r={5} fill={C.orange} />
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
  head: { height: 84, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, backgroundColor: '#FFFFFF' },
  logo: { width: 76, height: 45 },
  brand: { fontFamily: F.bold, fontSize: 17, color: C.text, letterSpacing: -0.3 },
  sub: { fontFamily: F.medium, fontSize: 15, color: C.text, marginTop: 3 },
  avatar: { width: 42, height: 42, backgroundColor: C.navyDeep },
  avatarText: { fontFamily: F.bold, fontSize: 17, color: C.white },
  bar: { flexGrow: 0, width: '31%', backgroundColor: C.adminBar },
  item: { height: 51, flexDirection: 'row', alignItems: 'center', gap: 9, paddingLeft: 12, paddingRight: 6 },
  itemText: { flex: 1, fontFamily: F.medium, fontSize: 13.5, color: C.white },
  page: { padding: 14, paddingBottom: 28 },
  title: { fontFamily: F.bold, fontSize: 21, color: C.text, marginTop: 6, marginBottom: 14, letterSpacing: -0.4 },
  total: { flex: 1, alignItems: 'center', paddingVertical: 15, paddingHorizontal: 8 },
  totalValue: { fontFamily: F.bold, fontSize: 18, color: C.text, marginTop: 6 },
  totalLabel: { fontFamily: F.regular, fontSize: 12.5, color: C.muted, marginTop: 5 },
  chart: { marginTop: 16, padding: 14, paddingBottom: 8 },
  cardTitle: { fontFamily: F.bold, fontSize: 15, color: C.text, letterSpacing: -0.2 },
  recent: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 11, marginBottom: 10 },
  numbers: { marginTop: 14, padding: 14, paddingBottom: 6 },
  count: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40 },
  countLabel: { flex: 1, fontFamily: F.regular, fontSize: 13.5, color: C.muted },
  countValue: { fontFamily: F.bold, fontSize: 14.5, color: C.text },
  car: { width: 50, height: 28 },
  recentTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  recentId: { flexShrink: 1, fontFamily: F.semi, fontSize: 11.5, color: C.text },
  confirmed: { backgroundColor: '#8DF0B2', borderRadius: 11, paddingHorizontal: 8, paddingVertical: 3 },
  confirmedText: { fontFamily: F.medium, fontSize: 10.5, color: '#0A5C2B' },
  recentRoute: { fontFamily: F.medium, fontSize: 11.5, color: C.text, marginTop: 5 },
});
