import { Alert, Text, View } from 'react-native';
import { styles } from '../theme/styles';

export function Header({ title, right = 'Help' }: { title: string; right?: string }) {
  return (
    <View style={styles.header}>
      <Text style={styles.headerTitle}>{title}</Text>
      <Text style={styles.headerRight} onPress={() => Alert.alert('Shri Shyam Taxi', `Support: 8433062980`)}>
        {right} ›
      </Text>
    </View>
  );
}
