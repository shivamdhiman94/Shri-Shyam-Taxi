import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps } from 'react';
import { C } from '../theme/colors';

type MciName = ComponentProps<typeof MaterialCommunityIcons>['name'];
type IonName = ComponentProps<typeof Ionicons>['name'];
export type IconName = MciName | `ion:${IonName}`;

// One icon for the whole app. Names starting with "ion:" come from Ionicons.
export function Icon({ name, size = 24, color = C.orange }: { name: IconName; size?: number; color?: string }) {
  return name.startsWith('ion:') ? (
    <Ionicons name={name.slice(4) as IonName} size={size} color={color} />
  ) : (
    <MaterialCommunityIcons name={name as MciName} size={size} color={color} />
  );
}
