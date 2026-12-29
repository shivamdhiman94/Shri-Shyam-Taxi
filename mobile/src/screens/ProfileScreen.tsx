import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { toMobileNumber } from '../auth/rules';
import { Icon, type IconName } from '../components/Icon';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Account, Role } from '../types';
import type { InfoPage } from './InfoScreen';

export type ProfilePage = InfoPage | 'Drivers' | 'Vehicles' | 'Transactions' | 'Earnings' | 'Codes';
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
type Item = { icon: IconName; label: string; value?: string; onPress?: () => void; roles?: Role[] };

export function ProfileScreen({ account, onPersonal, onSupplier, onAbout, onAdmin, onOpen, onLogout }: Props) {
  const personal: Item[] = [
    { icon: 'account-lock', label: 'Personal Information', onPress: onPersonal },
    { icon: 'star-circle', label: 'My Network' },
    { icon: 'percent-circle', label: 'Offers & Contest' },
    { icon: 'account-tie-hat', label: 'Manage Drivers', onPress: () => onOpen('Drivers'), roles: ['supplier'] },
    { icon: 'car', label: 'Manage Vehicles', onPress: () => onOpen('Vehicles'), roles: ['supplier'] },
    {
      icon: 'credit-card',
      label: 'Payment Methods',
      onPress: () => onOpen('Payment Methods'),
      roles: ['customer', 'supplier'],
    },
    { icon: 'google-translate', label: 'Language', value: 'English' },
    {
      icon: 'cash-sync',
      label: 'Transactions',
      onPress: () => onOpen(account.role === 'supplier' ? 'Earnings' : 'Transactions'),
      roles: ['customer', 'supplier'],
    },
  ];
  const general: Item[] = [
    { icon: 'information', label: 'About Us', onPress: onAbout },
    { icon: 'lock', label: 'Privacy Policy' },
    { icon: 'puzzle', label: 'App Tutorials', onPress: () => onOpen('App Tutorials') },
    { icon: 'check-decagram', label: 'Become a verified supplier', onPress: onSupplier, roles: ['customer'] },
    { icon: 'headset', label: 'Help & Support', onPress: () => onOpen('Help & Support') },
    ...(account.maySetUpCodes
      ? [{ icon: 'shield-key' as const, label: 'Authenticator App', onPress: () => onOpen('Codes') }]
      : []),
    { icon: 'view-dashboard', label: 'Admin Panel', onPress: onAdmin, roles: ['admin'] },
    { icon: 'logout', label: 'Logout', onPress: onLogout },
  ];
  const forRole = (items: Item[]) => items.filter(({ roles }) => !roles || roles.includes(account.role));
  const soon = (label: string) => Alert.alert(label, 'This is not available yet.');

  return (
    <>
      <Pressable accessibilityRole="button" style={s.head} onPress={onPersonal}>
        <Image source={require('../../assets/app/logo-badge.png')} style={s.logo} />
        <View style={{ flex: 1 }}>
          <Text style={s.name} numberOfLines={2}>
            {account.name ?? 'Add your name'}
          </Text>
          <View style={s.phoneRow}>
            <Text style={s.phone}>{toMobileNumber(account.phone ?? '')}</Text>
            <Icon name="ion:checkmark-circle" size={21} color="#0A84FF" />
          </View>
        </View>
        <Icon name="ion:chevron-forward" size={23} color="#7A3E12" />
      </Pressable>
      {[
        { title: 'Account', items: forRole(personal) },
        { title: 'General', items: forRole(general) },
      ].map((group) => (
        <View key={group.title}>
          <Text style={[styles.sectionTitle, s.groupTitle]}>{group.title}</Text>
          <View style={[styles.card, s.group]}>
            {group.items.map((item, i) => (
              <Pressable
                key={item.label}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                style={s.item}
                onPress={item.onPress ?? (() => soon(item.label))}
              >
                <View style={s.icon}>
                  <Icon name={item.icon} size={27} />
                </View>
                <View style={[s.itemText, i > 0 && s.line]}>
                  <Text style={s.label}>{item.label}</Text>
                  {item.value && <Text style={s.value}>{item.value}</Text>}
                  <Icon name="ion:chevron-forward" size={20} />
                </View>
              </Pressable>
            ))}
          </View>
        </View>
      ))}
    </>
  );
}

const s = StyleSheet.create({
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginHorizontal: -18,
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: C.bgTop,
  },
  logo: { width: 104, height: 104, borderRadius: 52 },
  name: { fontFamily: F.bold, fontSize: 20, color: C.text, letterSpacing: -0.5 },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 7 },
  phone: { fontFamily: F.semi, fontSize: 18, color: '#14162B' },
  groupTitle: { marginTop: 20, marginBottom: 10 },
  group: { paddingLeft: 12 },
  item: { flexDirection: 'row', alignItems: 'center', height: 50 },
  icon: { width: 48 },
  itemText: { flex: 1, height: '100%', flexDirection: 'row', alignItems: 'center', paddingRight: 12 },
  line: { borderTopWidth: 1, borderTopColor: C.border },
  label: { flex: 1, fontFamily: F.medium, fontSize: 15.5, color: C.text },
  value: { fontFamily: F.medium, fontSize: 15, color: C.text, marginRight: 10 },
});
