import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, View, type ImageStyle, type StyleProp } from 'react-native';
import { pictureAddress, type Folder } from '../api/files';
import { C } from '../theme/colors';
import { Icon } from './Icon';

type Props = { folder: Folder; path: string; label: string; style: StyleProp<ImageStyle>; whole?: boolean };

// A picture that only some people may see. The address is asked for when it is shown.
export function PrivatePicture({ folder, path, label, style, whole = false }: Props) {
  const [address, setAddress] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let open = true;
    setAddress(null);
    setFailed(false);
    pictureAddress(folder, path)
      .catch(() => null)
      .then((found) => {
        if (!open) return;
        setAddress(found);
        setFailed(!found);
      });
    return () => void (open = false);
  }, [folder, path]);
  if (address && !failed) {
    return (
      <Image
        source={{ uri: address }}
        style={style}
        resizeMode={whole ? 'contain' : 'cover'}
        accessible
        accessibilityLabel={label}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <View style={[style, { alignItems: 'center', justifyContent: 'center' }]}>
      {failed ? <Icon name="image-off-outline" color={C.muted} /> : <ActivityIndicator color={C.orange} />}
    </View>
  );
}
