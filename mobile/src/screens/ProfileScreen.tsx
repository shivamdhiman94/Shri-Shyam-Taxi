import { Alert, Text, TouchableOpacity, View } from 'react-native';
import { Header } from '../components/Header';
import { styles } from '../theme/styles';

const menu = [
  'Personal Information',
  'My Network',
  'Offers & Contest',
  'Manage Drivers',
  'Manage Vehicles',
  'Payment Methods',
  'Language',
  'Transactions',
];

export function ProfileScreen({ onLogout }: { onLogout: () => void }) {
  return (
    <>
      <Header title="Profile" />
      <View style={styles.profileHead}>
        <View style={styles.avatarLarge}>
          <Text style={{ fontSize: 32 }}>🚕</Text>
        </View>
        <Text style={styles.profileName}>Shri Shyam Taxi</Text>
        <Text style={styles.muted}>8433062980</Text>
        <Text style={styles.rating}>{'4.9  ★★★★★  (Demo rating)'}</Text>
      </View>
      <Text style={styles.sectionTitle}>Account</Text>
      {menu.map((m, i) => (
        <TouchableOpacity
          key={m}
          style={styles.menuItem}
          onPress={() => Alert.alert(m, `${m} screen will be completed in Phase 1 UI build.`)}
        >
          <Text style={styles.menuIcon}>{['♟', '✪', '％', '♙', '🚘', '▣', '文', '₹'][i]}</Text>
          <Text style={styles.menuText}>{m}</Text>
          <Text style={styles.chevron}>›</Text>
        </TouchableOpacity>
      ))}
      <Text style={styles.sectionTitle}>General</Text>
      {[
        'About us',
        'Privacy Policy',
        'Become a verified supplier',
        'App Tutorials',
        'Help & Support',
        'Logout',
      ].map((m) => (
        <TouchableOpacity
          key={m}
          style={styles.menuItem}
          onPress={() =>
            m === 'Logout' ? onLogout() : Alert.alert(m, 'This page is part of the UI prototype.')
          }
        >
          <Text style={styles.menuIcon}>✦</Text>
          <Text style={styles.menuText}>{m}</Text>
          <Text style={styles.chevron}>›</Text>
        </TouchableOpacity>
      ))}
    </>
  );
}
