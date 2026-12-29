import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon, type IconName } from '../components/Icon';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';

type Props = { isAdmin: boolean; onAbout: () => void; onAdmin: () => void; onLogout: () => void };
type Item = { icon: IconName; label: string; value?: string; onPress?: () => void };

const account: Item[] = [
  { icon: 'account-lock', label: 'Personal Information' },
  { icon: 'star-circle', label: 'My Network' },
  { icon: 'percent-circle', label: 'Offers & Contest' },
  { icon: 'account-tie-hat', label: 'Manage Drivers' },
  { icon: 'car', label: 'Manage Vehicles' },
  { icon: 'credit-card', label: 'Payment Methods' },
  { icon: 'google-translate', label: 'Language', value: 'English' },
  { icon: 'cash-sync', label: 'Transactions' },
];

export function ProfileScreen({ isAdmin, onAbout, onAdmin, onLogout }: Props) {
  const general: Item[] = [
    { icon: 'information', label: 'About Us', onPress: onAbout },
    { icon: 'lock', label: 'Privacy Policy' },
    { icon: 'puzzle', label: 'App Tutorials' },
    { icon: 'check-decagram', label: 'Become a verified supplier' },
    { icon: 'headset', label: 'Help & Support' },
    ...(isAdmin ? [{ icon: 'view-dashboard', label: 'Admin Panel', onPress: onAdmin } as Item] : []),
    { icon: 'logout', label: 'Logout', onPress: onLogout },
  ];
  const soon = (label: string) => Alert.alert(label, 'This page will be available in the full app.');

  return (
    <>
      <Pressable accessibilityRole="button" style={s.head} onPress={() => soon('Personal Information')}>
        <Image source={require('../../assets/app/logo-badge.png')} style={s.logo} />
        <View style={{ flex: 1 }}>
          <Text style={s.name}>Shri Shyam Taxi</Text>
          <View style={s.phoneRow}>
            <Text style={s.phone}>8433062980</Text>
            <Icon name="ion:checkmark-circle" size={21} color="#0A84FF" />
          </View>
        </View>
        <Icon name="ion:chevron-forward" size={23} color="#7A3E12" />
      </Pressable>
      {[
        { title: 'Account', items: account },
        { title: 'General', items: general },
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
