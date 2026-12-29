import { ActivityIndicator, Text, View } from 'react-native';
import { C } from '../theme/colors';
import { styles } from '../theme/styles';
import { Button } from './Button';

type Props = {
  // Why it could not be loaded.
  problem: string | null;
  loading: boolean;
  onRetry: () => void;
  // Shown when there is nothing to list.
  empty?: string | false;
};

// What stands in place of a list or page that is not there.
export function Notice({ problem, loading, onRetry, empty }: Props) {
  if (problem) {
    return (
      <View style={{ marginVertical: 16 }}>
        <Text style={[styles.muted, { textAlign: 'center' }]}>{problem}</Text>
        <Button title="Try again" onPress={onRetry} />
      </View>
    );
  }
  if (loading) {
    return <ActivityIndicator accessibilityLabel="Loading" color={C.orange} style={{ marginVertical: 24 }} />;
  }
  return empty ? (
    <Text style={[styles.muted, { textAlign: 'center', marginVertical: 32 }]}>{empty}</Text>
  ) : null;
}
