import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { toMobileNumber } from '../auth/rules';
import { Icon, type IconName } from '../components/Icon';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Account, Role } from '../types';
import type { InfoPage } from './InfoScreen';

export type ProfilePage = InfoPage | 'Drivers' | 'Vehicles' | 'Transactions' | 'Earnings' | 'Codes' | 'Delete Account';
type Props = {
  account: Account;
  onPersonal: () => void;
  onSupplier: () => void;
  onAbout: () => void;
  onAdmin: () => void;
  onOpen: (page: ProfilePage) => void;
  onLogout: () => void;
};
// Without "roles", everyone sees the item. Hiding one protects nothing: the database checks every action.
type Item = { icon: IconName; label: string; onPress: () => void; roles?: Role[] };

export function ProfileScreen({ account, onPersonal, onSupplier, onAbout, onAdmin, onOpen, onLogout }: Props) {
  const personal: Item[] = [
    { icon: 'account-lock', label: 'Personal Information', onPress: onPersonal },
    { icon: 'account-tie-hat', label: 'Manage Drivers', onPress: () => onOpen('Drivers'), roles: ['supplier'] },
    { icon: 'car', label: 'Manage Vehicles', onPress: () => onOpen('Vehicles'), roles: ['supplier'] },
    {
      icon: 'credit-card',
      label: 'Payment Methods',
      onPress: () => onOpen('Payment Methods'),
      roles: ['customer', 'supplier'],
    },
    {
      icon: 'cash-sync',
      label: 'Transactions',
      onPress: () => onOpen(account.role === 'supplier' ? 'Earnings' : 'Transactions'),
      roles: ['customer', 'supplier'],
    },
  ];
  const general: Item[] = [
    { icon: 'view-dashboard', label: 'Admin Panel', onPress: onAdmin, roles: ['admin'] },
    { icon: 'check-decagram', label: 'Become a verified supplier', onPress: onSupplier, roles: ['customer'] },
    { icon: 'information', label: 'About Us', onPress: onAbout },
    { icon: 'lock', label: 'Privacy Policy', onPress: () => onOpen('Privacy Policy') },
    { icon: 'puzzle', label: 'App Tutorials', onPress: () => onOpen('App Tutorials') },
    { icon: 'headset', label: 'Help & Support', onPress: () => onOpen('Help & Support') },
    ...(account.maySetUpCodes
      ? [{ icon: 'shield-key' as const, label: 'Authenticator App', onPress: () => onOpen('Codes') }]
      : []),
  ];
  const forRole = (items: Item[]) => items.filter(({ roles }) => !roles || roles.includes(account.role));

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${account.name ?? 'Add your name'}. Personal Information`}
        style={s.head}
        onPress={onPersonal}
      >
        <View style={{ flex: 1 }}>
          <Text style={s.name} numberOfLines={3}>
            {account.name ?? 'Add your name'}
          </Text>
          <View style={s.phoneRow}>
            <Text style={s.phone}>{toMobileNumber(account.phone ?? '')}</Text>
            <Icon name="ion:checkmark-circle" size={18} color={C.teal} />
          </View>
        </View>
        <Image source={require('../../assets/app/logo-badge.png')} style={s.logo} />
      </Pressable>

      <View style={s.tiles}>
        {forRole(personal).map(({ icon, label, onPress }) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={({ pressed }) => [styles.card, s.tile, pressed && { backgroundColor: C.raised }]}
            onPress={onPress}
          >
            <Icon name={icon} size={25} />
            <Text style={s.tileText}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <View style={{ marginTop: 14 }}>
        {forRole(general).map(({ label, onPress }) => (
          <Pressable
            key={label}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={s.item}
            onPress={onPress}
          >
            <Text style={s.label}>{label}</Text>
            <Icon name="ion:chevron-forward" size={19} color={C.muted} />
          </Pressable>
        ))}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Logout" style={s.logout} onPress={onLogout}>
        <Icon name="logout" size={21} color={C.coral} />
        <Text style={[s.label, { color: C.coral }]}>Logout</Text>
      </Pressable>
      {account.role !== 'admin' && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Delete Account"
          style={s.logout}
          onPress={() => onOpen('Delete Account')}
        >
          <Icon name="account-remove-outline" size={21} color={C.muted} />
          <Text style={[s.label, { color: C.muted }]}>Delete Account</Text>
        </Pressable>
      )}
    </>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 16, paddingTop: 20 },
  logo: { width: 72, height: 72, borderRadius: 36 },
  name: { fontFamily: F.bold, fontSize: 34, lineHeight: 41, letterSpacing: -1.3, color: C.text },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  phone: { fontFamily: F.regular, fontSize: 16, color: C.muted },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 24 },
  tile: { flexGrow: 1, flexBasis: '40%', minHeight: 106, justifyContent: 'space-between', gap: 14, padding: 18 },
  tileText: { fontFamily: F.semi, fontSize: 14.5, lineHeight: 20, color: C.text },
  item: { flexDirection: 'row', alignItems: 'center', minHeight: 56, borderBottomWidth: 1, borderBottomColor: C.line },
  label: { flex: 1, fontFamily: F.medium, fontSize: 15, color: C.text },
  logout: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 60 },
});
