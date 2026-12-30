import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, F } from '../theme/colors';
import { EDGE, shadow } from '../theme/styles';
import type { Tab } from '../types';
import { Icon, type IconName } from './Icon';

const tabs: { tab: Tab; name: string; icon: IconName }[] = [
  { tab: 'Market', name: 'Home', icon: 'home-variant-outline' },
  { tab: 'My Bookings', name: 'Bookings', icon: 'clipboard-text-outline' },
  { tab: 'Post', name: 'Book', icon: 'plus' },
  { tab: 'Chat', name: 'Chat', icon: 'ion:chatbubble-outline' },
  { tab: 'Profile', name: 'Profile', icon: 'account-outline' },
];

// Drivers look for bookings instead of making them.
const find: (typeof tabs)[number] = { tab: 'Post', name: 'Find', icon: 'ion:search-outline' };

const HEIGHT = 66;
const GAP = 14;
// The bar lies over the screen, so the content ends this much higher.
export const NAV_SPACE = HEIGHT + GAP + 24;

type Props = { tab: Tab; driver: boolean; onChange: (tab: Tab) => void };

export function BottomNav({ tab, driver, onChange }: Props) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View style={[s.bar, { bottom: bottom + GAP }]}>
      {tabs.map((one) => {
        const item = driver && one.tab === 'Post' ? find : one;
        const on = item.tab === tab;
        return (
          <Pressable
            key={item.tab}
            accessibilityRole="tab"
            accessibilityLabel={item.name}
            accessibilityState={{ selected: on }}
            onPress={() => onChange(item.tab)}
            style={[s.item, on && s.on]}
          >
            <Icon name={item.icon} size={24} color={on ? C.ink : C.text} />
            {on && (
              <Text style={s.label} numberOfLines={1} maxFontSizeMultiplier={1.2}>
                {item.name}
              </Text>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: EDGE,
    right: EDGE,
    height: HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: HEIGHT / 2,
    backgroundColor: C.raised,
    paddingHorizontal: 7,
    ...shadow,
  },
  item: { flexGrow: 1, minWidth: 44, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  on: { flexGrow: 0, flexDirection: 'row', gap: 8, paddingHorizontal: 17, backgroundColor: C.gold },
  label: { fontFamily: F.semi, fontSize: 14, color: C.ink },
});
