import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import type { DevicePushToken } from 'expo-notifications';
import { Platform } from 'react-native';
import { registerPhone } from '../api/notifications';
import { C } from '../theme/colors';

// Expo Go has no push notifications on Android, and the library already complains there when it is loaded.
export const pushIsPossible = !isRunningInExpoGo() && Platform.OS !== 'web';
const library = () => import('expo-notifications');

export type PushState = 'on' | 'off' | 'refused' | 'unavailable';

async function register(devicePushToken?: DevicePushToken): Promise<void> {
  const { getExpoPushTokenAsync } = await library();
  const projectId = Constants.expoConfig?.extra?.eas?.projectId as string;
  const { data } = await getExpoPushTokenAsync({ projectId, devicePushToken });
  await registerPhone(data, Platform.OS === 'ios' ? 'ios' : 'android');
}

// Asks for the permission if the person was not asked before, and tells the server the address of this phone.
export async function startPush(): Promise<PushState> {
  if (!pushIsPossible) return 'unavailable';
  const notifications = await library();
  if (Platform.OS === 'android') {
    const { HIGH } = notifications.AndroidImportance;
    // The names of the channels are also in supabase/functions/send-push.
    await notifications.setNotificationChannelAsync('bookings', {
      name: 'Bookings and trips',
      importance: HIGH,
      lightColor: C.orange,
    });
    await notifications.setNotificationChannelAsync('chat', {
      name: 'Chat messages',
      importance: HIGH,
      lightColor: C.orange,
    });
  }
  let permission = await notifications.getPermissionsAsync();
  if (!permission.granted && permission.canAskAgain) permission = await notifications.requestPermissionsAsync();
  if (!permission.granted) return permission.canAskAgain ? 'off' : 'refused';
  try {
    await register();
    return 'on';
  } catch {
    // Without internet, or in a build without Firebase.
    return 'unavailable';
  }
}

export type Tapped = { notification?: string; booking?: string; chat?: string };

// Calls the listener with each tapped notification, also with the one that opened the app. Shows notifications while
// the app is open, and tells the server when the address of the phone changes.
export function onTap(listener: (tapped: Tapped) => void): () => void {
  if (!pushIsPossible) return () => undefined;
  let stopped = false;
  const listening: { remove: () => void }[] = [];
  void library().then((notifications) => {
    if (stopped) return;
    notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
    const tell = (response: { notification: { request: { content: { data: unknown } } } } | null) => {
      if (!response) return;
      // Otherwise the next person who logs in on this phone would be sent there too.
      notifications.clearLastNotificationResponse();
      listener((response.notification.request.content.data ?? {}) as Tapped);
    };
    tell(notifications.getLastNotificationResponse());
    listening.push(
      notifications.addNotificationResponseReceivedListener(tell),
      notifications.addPushTokenListener((token) => void register(token).catch(() => undefined)),
    );
  });
  return () => {
    stopped = true;
    listening.forEach((one) => one.remove());
  };
}
