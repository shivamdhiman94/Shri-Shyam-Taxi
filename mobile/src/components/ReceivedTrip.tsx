import { useState } from 'react';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';
import { loadContacts, loadProgress, setCrew, takeStep } from '../api/trips';
import { toMobileNumber } from '../auth/rules';
import { agoText, rupees } from '../data/bookingRules';
import { inBackground, startSharing, stopSharing, useSharing } from '../data/sharing';
import { useAction, confirm } from '../data/useAction';
import { useEvery, useLoad } from '../data/useLoad';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { BookingDetails, Progress, Role, Step } from '../types';
import { Button } from './Button';
import { CrewChoice } from './CrewChoice';
import { Icon } from './Icon';
import { Line } from './Line';
import { Notice } from './Notice';
import { SmallButton } from './SmallButton';
import { TripSteps } from './TripSteps';

export const call = (phone: string) =>
  Linking.openURL(`tel:${phone}`).catch(() => Alert.alert('Call not started', toMobileNumber(phone)));

function nextStep(status: string, progress: Progress): { step: Step; title: string; text: string } | null {
  if (status === 'on_trip') {
    return { step: 'complete', title: 'Complete Trip', text: 'The trip will be closed. This cannot be undone.' };
  }
  if (status !== 'assigned') return null;
  if (!progress.acceptedAt) {
    return { step: 'accepted', title: 'Accept Trip', text: 'The customer will see that you are coming.' };
  }
  if (!progress.arrivingAt) {
    return { step: 'arriving', title: 'On My Way', text: 'The customer will see that you set out for the pickup.' };
  }
  if (!progress.arrivedAt) {
    return { step: 'arrived', title: 'Arrived at Pickup', text: 'The customer will see that you are there.' };
  }
  return { step: 'start', title: 'Start Trip', text: 'The driver and vehicle can no longer be changed.' };
}

type Props = {
  booking: BookingDetails;
  role: Role;
  // After a change. Loads the booking again.
  onChanged: () => void;
  onChat: () => void;
};

// What a supplier or driver sees and does with a booking that is assigned to them.
export function ReceivedTrip({ booking, role, onChanged, onChat }: Props) {
  const open = booking.status === 'assigned' || booking.status === 'on_trip';
  const trip = useLoad(
    async () => (open ? { contacts: await loadContacts(booking.id), progress: await loadProgress(booking.id) } : null),
    `${booking.id} ${booking.status}`,
  );
  const [choosing, setChoosing] = useState(false);
  const { busy, run } = useAction();
  const sharing = useSharing();
  useEvery(30, () => void trip.again(true));
  if (!open) return null;
  if (!trip.data) return <Notice problem={trip.problem} loading={trip.loading} onRetry={() => void trip.again()} />;
  const { contacts, progress } = trip.data;
  if (!contacts || !progress) return null;

  const reload = () => {
    void trip.again(true);
    onChanged();
  };
  const share = () => void run('Location not shared', () => startSharing(booking.id));
  const explain = () =>
    Alert.alert(
      'Share your location?',
      'Until this trip ends, the customer of this booking and our office can see where you are. ' +
        (inBackground
          ? 'This goes on while the app is in the background, and your phone shows it all the time. '
          : 'Please keep the app open. ') +
        'You can stop it at any time.',
      [
        { text: 'Not now', style: 'cancel' },
        { text: 'Share', onPress: share },
      ],
    );
  const take = (step: Step, title: string) =>
    void run(
      title,
      () => takeStep(booking.id, step),
      () => {
        reload();
        if (step === 'complete') void stopSharing();
        if (step === 'arriving' && role === 'driver') explain();
      },
    );

  const next = contacts.driverName ? nextStep(booking.status, progress) : null;
  const started = booking.history.findLast(({ status }) => status === 'on_trip')?.at ?? null;
  const shares = sharing.bookingId === booking.id;
  return (
    <>
      <View style={[styles.card, s.card]}>
        <Text style={s.title}>Customer</Text>
        <Line label="Name" value={contacts.customerName ?? 'Not known'} />
        {contacts.customerPhone && <Line label="Mobile Number" value={toMobileNumber(contacts.customerPhone)} />}
        {contacts.due !== null && <Line label="Left to collect" value={rupees(contacts.due)} />}
        <View style={s.buttons}>
          {contacts.customerPhone && (
            <SmallButton title="Call" icon="phone" color={C.teal} onPress={() => void call(contacts.customerPhone!)} />
          )}
          <SmallButton title="Chat" icon="ion:chatbubble-ellipses" onPress={onChat} />
        </View>
      </View>

      <View style={[styles.card, s.card]}>
        <Text style={s.title}>Trip</Text>
        {contacts.driverName ? (
          <>
            <Line label="Driver" value={contacts.driverName} />
            <Line label="Vehicle" value={[contacts.car, contacts.model].filter(Boolean).join(' • ')} />
            <TripSteps progress={progress} status={booking.status} startedAt={started} />
          </>
        ) : (
          role !== 'supplier' && <Text style={[styles.muted, { marginTop: 8 }]}>No driver is assigned.</Text>
        )}
        {next && (
          <Button
            title={busy ? 'Please wait...' : next.title}
            onPress={() => confirm(`${next.title}?`, next.text, next.title, () => take(next.step, next.title))}
          />
        )}
        {role === 'supplier' &&
          booking.status === 'assigned' &&
          (choosing || !contacts.driverName ? (
            <CrewChoice
              bookingId={booking.id}
              wanted={booking.vehicle}
              now={{ driverId: null, carId: null }}
              busy={busy}
              onSave={(driverId, carId) =>
                void run(
                  'Not assigned',
                  () => setCrew(booking.id, driverId!, carId!),
                  () => {
                    setChoosing(false);
                    reload();
                  },
                )
              }
            />
          ) : (
            <View style={s.buttons}>
              <SmallButton
                title="Change Driver"
                icon="account-switch"
                color={C.raised}
                onPress={() => setChoosing(true)}
              />
            </View>
          ))}
      </View>

      {role === 'driver' && progress.arrivingAt && (
        <View style={[styles.card, s.card]}>
          <View style={s.top}>
            <Icon name="map-marker" size={28} color={shares ? C.teal : C.muted} />
            <Text style={s.title}>{shares ? 'Your location is shared' : 'Your location is not shared'}</Text>
          </View>
          <Text style={[styles.muted, { marginTop: 8 }]}>
            {shares
              ? (sharing.problem ??
                (sharing.sentAt ? `Last sent ${agoText(sharing.sentAt)}.` : 'Waiting for the first position...'))
              : 'The customer sees where you are only while you share it.'}
            {shares && !inBackground && ' Please keep the app open.'}
          </Text>
          <Button
            title={shares ? 'Stop Sharing' : 'Share Location'}
            onPress={shares ? () => void stopSharing() : explain}
          />
        </View>
      )}
    </>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, marginTop: 14 },
  title: { flexShrink: 1, fontFamily: F.bold, fontSize: 16.5, color: C.text },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
});
