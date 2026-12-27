import { Text, TouchableOpacity, View } from 'react-native';
import { styles } from '../theme/styles';
import type { Tab } from '../types';

export function BottomNav({ tab, onChange }: { tab: Tab; onChange: (tab: Tab) => void }) {
  return (
    <View style={styles.bottomNav}>
      {(['Market', 'My Bookings', 'Post', 'Chat', 'Profile'] as Tab[]).map((t, i) => (
        <TouchableOpacity key={t} onPress={() => onChange(t)} style={styles.navItem}>
          <Text style={[styles.navIcon, tab === t && styles.navSelected]}>
            {['⌂', '▣', '＋', '☏', '♟'][i]}
          </Text>
          <Text style={[styles.navLabel, tab === t && styles.navSelected]}>{t === 'Post' ? '' : t}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}
