import { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { loadContacts, loadProgress, giveBack, takeStep } from '../api/trips';
import { toMobileNumber } from '../auth/rules';
import { agoText, hasDriver, rupees } from '../data/bookingRules';
import { inBackground, startSharing, stopSharing, useSharing } from '../data/sharing';
import { useAction, confirm } from '../data/useAction';
import { useEvery, useLoad } from '../data/useLoad';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { BookingDetails, Progress, Step } from '../types';
import { Button } from './Button';
import { FormField } from './FormField';
import { Icon } from './Icon';
import { Line } from './Line';
import { Notice } from './Notice';
import { SmallButton } from './SmallButton';
import { TripSteps } from './TripSteps';

export const call = (phone: string) =>
  Linking.openURL(`tel:${phone}`).catch(() => Alert.alert('Call not started', toMobileNumber(phone)));

function nextStep(status: string, progress: Progress): { step: Step; title: string; text: string } | null {
  if (status === 'on_trip') {
    return { step: 'end', title: 'End Trip', text: 'The customer is asked to pay in the app. This cannot be undone.' };
  }
  if (status !== 'assigned') return null;
  if (!progress.arrivingAt) {
    return { step: 'arriving', title: 'On My Way', text: 'The customer will see that you set out for the pickup.' };
  }
  if (!progress.arrivedAt) {
    return { step: 'arrived', title: 'Arrived at Pickup', text: 'The customer will see that you are there.' };
  }
  return { step: 'start', title: 'Start Trip', text: 'The customer has got in and the trip begins.' };
}

type Props = {
  booking: BookingDetails;
  // After a change. Loads the booking again.
  onChanged: () => void;
  onChat: () => void;
  // The trip belongs to nobody or someone else now, so this page has nothing to show any more.
  onGivenBack: () => void;
  // While the driver writes a reason, nothing should move.
  onWriting: (open: boolean) => void;
};

// What a driver sees and does with a trip that a customer gave them.
export function ReceivedTrip({ booking, onChanged, onChat, onGivenBack, onWriting }: Props) {
  const open = hasDriver(booking);
  const trip = useLoad(
    async () => (open ? { contacts: await loadContacts(booking.id), progress: await loadProgress(booking.id) } : null),
    `${booking.id} ${booking.status}`,
  );
  // The text of the reason, or nothing while the driver does not want to give the trip back.
  const [reason, setReason] = useState<string | null>(null);
  const { busy, run } = useAction();
  const sharing = useSharing();
  useEvery(30, () => void trip.again(true));
  if (booking.status === 'completed' && booking.fare !== null && booking.fee !== null) {
    return <Money fare={booking.fare} fee={booking.fee} paid />;
  }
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
        if (step === 'end') void stopSharing();
        if (step === 'arriving') explain();
      },
    );

  const write = (text: string | null) => {
    setReason(text);
    onWriting(text !== null);
  };
  const giveItBack = () => {
    if (!reason?.trim()) return Alert.alert('Enter reason', 'Please tell the customer why you cannot come.');
    confirm('Give this trip back?', 'The customer looks for another driver. You cannot get it again.', 'Give Back', () =>
      void run(
        'Not given back',
        () => giveBack(booking.id, reason.trim()),
        () => {
          write(null);
          void stopSharing();
          Alert.alert('Trip given back', 'The customer can choose another driver now.');
          onGivenBack();
        },
      ),
    );
  };

  const next = nextStep(booking.status, progress);
  const started = booking.history.findLast(({ status }) => status === 'on_trip')?.at ?? null;
  const shares = sharing.bookingId === booking.id;
  return (
    <>
      <View style={[styles.card, s.card]}>
        <Text style={s.title}>Customer</Text>
        <Line label="Name" value={contacts.customerName ?? 'Not known'} />
        {contacts.customerPhone && <Line label="Mobile Number" value={toMobileNumber(contacts.customerPhone)} />}
        <View style={s.buttons}>
          {contacts.customerPhone && (
            <SmallButton title="Call" icon="phone" color={C.teal} onPress={() => void call(contacts.customerPhone!)} />
          )}
          <SmallButton title="Chat" icon="ion:chatbubble-ellipses" onPress={onChat} />
        </View>
      </View>

      <View style={[styles.card, s.card]}>
        <Text style={s.title}>Trip</Text>
        <Line label="Vehicle" value={[contacts.car, contacts.model].filter(Boolean).join(' • ')} />
        <TripSteps progress={progress} status={booking.status} startedAt={started} />
        {next && (
          <Button
            title={busy ? 'Please wait...' : next.title}
            onPress={() => confirm(`${next.title}?`, next.text, next.title, () => take(next.step, next.title))}
          />
        )}
        {booking.status === 'assigned' &&
          (reason === null ? (
            <Pressable accessibilityRole="button" hitSlop={8} style={s.link} onPress={() => write('')}>
              <Text style={[styles.link, { color: C.coral }]}>I Cannot Come</Text>
            </Pressable>
          ) : (
            <>
              <FormField
                inCard
                label="Reason"
                value={reason}
                onChangeText={write}
                placeholder="The customer can read this"
                maxLength={500}
              />
              <Button title={busy ? 'Please wait...' : 'Give Trip Back'} onPress={giveItBack} />
              <Pressable accessibilityRole="button" hitSlop={8} style={s.link} onPress={() => write(null)}>
                <Text style={[styles.link, { color: C.muted }]}>Close</Text>
              </Pressable>
            </>
          ))}
      </View>

      {booking.fare !== null && booking.fee !== null && (
        <Money fare={booking.fare} fee={booking.fee} waiting={booking.status === 'payment_due'} />
      )}

      {progress.arrivingAt && booking.status !== 'payment_due' && (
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

// What the driver gets for this trip.
function Money({ fare, fee, waiting = false, paid = false }: { fare: number; fee: number; waiting?: boolean; paid?: boolean }) {
  return (
    <View style={[styles.card, s.card]}>
      <Text style={s.title}>{paid ? 'Paid' : waiting ? 'Waiting for the payment' : 'Your money'}</Text>
      <Line label="Customer pays" value={rupees(fare)} />
      <Line label="Platform fee" value={rupees(fee)} />
      <Line label="You get" value={rupees(fare - fee)} />
      {!paid && (
        <Text style={[styles.muted, { marginTop: 10 }]}>
          The customer pays in the app after the trip. Please do not take money yourself.
        </Text>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  link: { alignSelf: 'center', marginTop: 14, padding: 8 },
  card: { padding: 16, marginTop: 14 },
  title: { flexShrink: 1, fontFamily: F.bold, fontSize: 16.5, color: C.text },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
});
