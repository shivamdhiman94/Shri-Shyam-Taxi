import { Alert, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Header } from '../components/Header';
import { C } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Booking } from '../types';

type Props = { bookings: Booking[]; search: string; setSearch: (text: string) => void };

export function MarketScreen({ bookings, search, setSearch }: Props) {
  return (
    <>
      <Header title="Shri Shyam Taxi" />
      <View style={styles.stats}>
        <View style={styles.stat}>
          <Text style={styles.statNumber}>12</Text>
          <Text style={styles.statLabel}>Active Bookings</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.stat}>
          <Text style={styles.statNumber}>₹48K</Text>
          <Text style={styles.statLabel}>Monthly Earnings</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.stat}>
          <Text style={styles.statNumber}>8</Text>
          <Text style={styles.statLabel}>Vehicles</Text>
        </View>
      </View>
      <View style={styles.searchRow}>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="⌕  Search by booking ID..."
          style={[styles.input, { flex: 1, marginBottom: 0 }]}
        />
        <TouchableOpacity style={styles.filter}>
          <Text style={{ fontSize: 20 }}>☷</Text>
        </TouchableOpacity>
      </View>
      <View style={styles.quickRow}>
        {[
          ['🛡️', 'Car Insurance'],
          ['▶️', 'Tutorial Videos'],
          ['⚖️', 'Rules & Regulations'],
        ].map(([icon, label]) => (
          <TouchableOpacity
            key={label}
            style={styles.quickCard}
            onPress={() => Alert.alert(label, 'This section will be available in the full app.')}
          >
            <Text style={{ fontSize: 23 }}>{icon}</Text>
            <Text style={styles.quickText}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>
      <View style={styles.sectionRow}>
        <Text style={styles.sectionTitle}>Popular Bookings</Text>
        <Text style={styles.orangeText}>View All →</Text>
      </View>
      {bookings
        .filter(
          (b) =>
            b.id.includes(search) ||
            b.from.toLowerCase().includes(search.toLowerCase()) ||
            b.to.toLowerCase().includes(search.toLowerCase()),
        )
        .map((b) => (
          <View style={styles.bookingCard} key={b.id}>
            <View style={styles.cardTop}>
              <Text style={styles.muted}>ID: {b.id}</Text>
              <Text
                style={[
                  styles.status,
                  { color: b.status === 'Open' ? C.green : b.status === 'Ended' ? C.orange : C.red },
                ]}
              >
                {b.status}
              </Text>
            </View>
            <View style={styles.routeRow}>
              <Text style={styles.route}>{b.from}</Text>
              <Text style={styles.routeArrow}> ···→ </Text>
              <Text style={styles.route}>{b.to}</Text>
            </View>
            <Text style={styles.cardMeta}>
              {b.trip}
              {'  •  '}
              {b.vehicle}
            </Text>
            <View style={styles.cardBottom}>
              <Text style={styles.muted}>{b.time}</Text>
              <Text style={styles.price}>{b.amount}</Text>
            </View>
            <TouchableOpacity
              onPress={() =>
                Alert.alert('Booking details', `Booking ${b.id}\n${b.from} to ${b.to}\n${b.vehicle}`)
              }
            >
              <Text style={styles.detailsLink}>View details →</Text>
            </TouchableOpacity>
          </View>
        ))}
      <View style={styles.banner}>
        <Text style={styles.bannerTitle}>Ride securely with Shri Shyam Taxi</Text>
        <Text style={styles.bannerSub}>Reliable journeys, trusted travel.</Text>
      </View>
    </>
  );
}
