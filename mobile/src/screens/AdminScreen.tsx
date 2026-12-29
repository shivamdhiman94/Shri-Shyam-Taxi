import { useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
import { Icon, type IconName } from '../components/Icon';
import { useBack } from '../components/useBack';
import type { demoAdmin } from '../data/demoAdmin';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';

type Props = { data: typeof demoAdmin; onBack: () => void; onLogout: () => void };

const menu: { icon: IconName; label: string }[] = [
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

// The look of the admin panel, with demo data. Real data needs the second sign-in step first.
export function AdminScreen({ data, onBack, onLogout }: Props) {
  useBack(onBack);
  const soon = (label: string) => Alert.alert(label, 'This admin page is not built yet.');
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
          <Text style={s.avatarText}>A</Text>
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
              onPress={() => (item.label === 'Logout' ? onLogout() : i > 0 && soon(item.label))}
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
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Total icon="car" value={data.totalBookings} label="Total Bookings" />
            <Total icon="currency-inr" value={data.totalEarnings} label="Total Earnings" />
          </View>
          <View style={[styles.card, s.chart]}>
            <Text style={s.cardTitle}>Bookings Overview</Text>
            <Chart months={data.months} />
          </View>
          <View style={[styles.sectionRow, { marginTop: 20 }]}>
            <Text style={s.cardTitle}>Recent Bookings</Text>
            <Pressable
              accessibilityRole="button"
              hitSlop={12}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}
              onPress={() => soon('Bookings')}
            >
              <Text style={[styles.link, { fontSize: 12.5 }]}>View All</Text>
              <Icon name="ion:arrow-forward" size={14} />
            </Pressable>
          </View>
          <View style={[styles.card, s.recent]}>
            <Image source={require('../../assets/app/car-right.png')} style={s.car} resizeMode="contain" />
            <View style={{ flex: 1 }}>
              <View style={s.recentTop}>
                <Text style={s.recentId} numberOfLines={1}>
                  ID:{data.recent.id}
                </Text>
                <View style={s.confirmed}>
                  <Text style={s.confirmedText}>{data.recent.status}</Text>
                </View>
              </View>
              <Text style={s.recentRoute} numberOfLines={1}>
                {data.recent.from} <Text style={{ color: C.orange }}>→</Text> {data.recent.to}
              </Text>
            </View>
          </View>
        </ScrollView>
      </View>
    </View>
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
const TOP = 30;

function Chart({ months }: { months: { month: string; bookings: number }[] }) {
  const [width, setWidth] = useState(0);
  const left = 26;
  const y = (n: number) => BASE - (n / TOP) * (BASE - 8);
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
          {[0, 10, 20, 30].map((n) => (
            <Line key={n} x1={left} x2={width} y1={y(n)} y2={y(n)} stroke="#EBE9F2" strokeWidth={1} />
          ))}
          {[10, 20, 30].map((n) => (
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
  recent: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 11 },
  car: { width: 50, height: 28 },
  recentTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  recentId: { flexShrink: 1, fontFamily: F.semi, fontSize: 11.5, color: C.text },
  confirmed: { backgroundColor: '#8DF0B2', borderRadius: 11, paddingHorizontal: 8, paddingVertical: 3 },
  confirmedText: { fontFamily: F.medium, fontSize: 10.5, color: '#0A5C2B' },
  recentRoute: { fontFamily: F.medium, fontSize: 11.5, color: C.text, marginTop: 5 },
});
