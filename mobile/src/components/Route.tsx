import { Text, View } from 'react-native';
import { styles } from '../theme/styles';
import { Icon } from './Icon';
import { C } from '../theme/colors';

// "Saharanpur ····> Delhi"
export function Route({ from, to }: { from: string; to: string }) {
  return (
    <View style={styles.routeRow} accessible accessibilityLabel={`${from} to ${to}`}>
      <Text style={styles.route}>{from}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {[0, 1, 2, 3].map((dot) => (
          <View key={dot} style={{ width: 2.5, height: 2, marginRight: 1.5, backgroundColor: C.orange }} />
        ))}
        <View style={{ marginLeft: -4 }}>
          <Icon name="ion:arrow-forward" size={15} />
        </View>
      </View>
      <Text style={styles.route}>{to}</Text>
    </View>
  );
}
