import { StyleSheet, View } from 'react-native';
import { C } from '../theme/colors';
import { styles } from '../theme/styles';
import { Icon } from './Icon';
import { PrivatePicture } from './PrivatePicture';

// The face of a driver, or a sign in its place while there is no photo.
export function DriverPhoto({ path, name }: { path: string | null; name: string }) {
  if (path) return <PrivatePicture folder="driver-photos" path={path} label={`Photo of ${name}`} style={s.photo} />;
  return (
    <View style={[s.photo, styles.round]}>
      <Icon name="account" size={32} color={C.text} />
    </View>
  );
}

const s = StyleSheet.create({ photo: { width: 54, height: 54, borderRadius: 27, backgroundColor: C.raised } });
