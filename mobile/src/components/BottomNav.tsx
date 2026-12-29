import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Tab } from '../types';
import { Icon, type IconName } from './Icon';

const tabs: { tab: Tab; icon: IconName; selected: IconName }[] = [
  { tab: 'Market', icon: 'home-variant-outline', selected: 'home-variant' },
  { tab: 'My Bookings', icon: 'camera-outline', selected: 'camera' },
  { tab: 'Post', icon: 'plus', selected: 'plus' },
  { tab: 'Chat', icon: 'ion:chatbubbles-outline', selected: 'ion:chatbubbles' },
  { tab: 'Profile', icon: 'account-outline', selected: 'account' },
];

export function BottomNav({ tab, onChange }: { tab: Tab; onChange: (tab: Tab) => void }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[s.bar, { paddingBottom: bottom, height: 66 + bottom }]}>
      {tabs.map((item) => {
        const color = item.tab === tab ? C.orange : C.muted;
        return (
          <Pressable
            key={item.tab}
            accessibilityRole="tab"
            accessibilityLabel={item.tab === 'Post' ? 'Create Booking' : item.tab}
            accessibilityState={{ selected: item.tab === tab }}
            onPress={() => onChange(item.tab)}
            style={s.item}
          >
            {item.tab === 'Post' ? (
              <View style={[styles.round, s.plus]}>
                <Icon name="plus" size={29} color={C.white} />
              </View>
            ) : (
              <>
                <Icon name={item.tab === tab ? item.selected : item.icon} size={27} color={color} />
                <Text style={[s.label, { color }]} numberOfLines={1} adjustsFontSizeToFit>
                  {item.tab}
                </Text>
              </>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: '#FEF9F5',
    borderTopWidth: 1,
    borderTopColor: C.border,
    paddingHorizontal: 2,
  },
  item: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: F.medium, fontSize: 11, letterSpacing: -0.1, marginTop: 2 },
  plus: { width: 48, height: 48, backgroundColor: C.plus },
});
