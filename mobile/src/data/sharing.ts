import { isRunningInExpoGo } from 'expo';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { Refused } from '../api/action';
import { AppProblem } from '../api/supabase';
import { sendPosition } from '../api/trips';
import { C } from '../theme/colors';

// Sends the position of the driver to the customer of one trip. It only starts when the driver taps the button, and the
// server says when to stop: when the trip ended, moved to someone else, or the driver went off duty.

const TASK = 'trip-location';
const SECONDS = 15;
// Expo Go cannot go on when the app is in the background. The built app can, with a notification on Android and the
// blue mark on the iPhone, so that the driver always sees it.
export const inBackground = !isRunningInExpoGo() && Platform.OS !== 'web';

type State = { bookingId: string | null; sentAt: Date | null; problem: string | null };
let state: State = { bookingId: null, sentAt: null, problem: null };
const listeners = new Set<() => void>();
function set(change: Partial<State>) {
  state = { ...state, ...change };
  listeners.forEach((listener) => listener());
}
export const useSharing = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => state,
  );

let watching: Location.LocationSubscription | null = null;
let sending = false;
let lastTry = 0;

async function send({ coords, timestamp }: Location.LocationObject) {
  const { bookingId } = state;
  // A phone may report every second. The customer does not need that.
  if (!bookingId || sending || Date.now() - lastTry < (SECONDS - 2) * 1000) return;
  sending = true;
  lastTry = Date.now();
  const { latitude, longitude, accuracy } = coords;
  try {
    const goOn = await sendPosition(bookingId, { latitude, longitude, accuracy, at: new Date(timestamp) });
    if (state.bookingId !== bookingId) return;
    if (goOn) set({ sentAt: new Date(), problem: null });
    else await stopSharing();
  } catch (error) {
    if (error instanceof Refused) await stopSharing();
    // Without internet, the next position is sent instead.
    else if (state.bookingId === bookingId) set({ problem: (error as Error).message });
  } finally {
    sending = false;
  }
}

// Has to be known as soon as the app starts.
if (inBackground) {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data }) => {
    const last = data?.locations?.at(-1);
    if (last) await send(last);
  });
}

export async function startSharing(bookingId: string): Promise<void> {
  const { granted, canAskAgain } = await Location.requestForegroundPermissionsAsync();
  if (!granted) {
    throw new AppProblem(
      canAskAgain
        ? 'The customer cannot see where you are without this permission.'
        : 'Please allow the location for this app in the settings of your phone.',
    );
  }
  if (!(await Location.hasServicesEnabledAsync())) throw new AppProblem('Please turn on the location of your phone.');
  await stopSharing();
  lastTry = 0;
  set({ bookingId, sentAt: null, problem: null });
  try {
    if (inBackground) {
      await Location.startLocationUpdatesAsync(TASK, {
        accuracy: Location.Accuracy.High,
        timeInterval: SECONDS * 1000,
        distanceInterval: 0,
        showsBackgroundLocationIndicator: true,
        activityType: Location.ActivityType.AutomotiveNavigation,
        foregroundService: {
          notificationTitle: 'Your location is shared',
          notificationBody: 'The customer of your trip can see where you are.',
          notificationColor: C.orange,
          killServiceOnDestroy: true,
        },
      });
    } else {
      watching = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, timeInterval: SECONDS * 1000, distanceInterval: 0 },
        (position) => void send(position),
        () => set({ problem: 'The phone does not know where it is.' }),
      );
    }
  } catch {
    await stopSharing();
    throw new AppProblem('The location could not be started. Please try again.');
  }
}

export async function stopSharing(): Promise<void> {
  set({ bookingId: null, sentAt: null, problem: null });
  watching?.remove();
  watching = null;
  if (inBackground && (await Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false))) {
    await Location.stopLocationUpdatesAsync(TASK).catch(() => undefined);
  }
}
