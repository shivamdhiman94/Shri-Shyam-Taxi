import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { onChange } from '../api/live';
import { loadContacts, loadProgress } from '../api/trips';
import { useEvery, useLoad } from '../data/useLoad';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { BookingDetails } from '../types';
import { LiveLocation } from './LiveLocation';
import { Line } from './Line';
import { Notice } from './Notice';
import { PrivatePicture } from './PrivatePicture';
import { call } from './ReceivedTrip';
import { SmallButton } from './SmallButton';
import { TripSteps } from './TripSteps';

// Who drives the customer, how far the driver is, and where.
export function OwnTrip({ booking }: { booking: BookingDetails }) {
  const trip = useLoad(
    async () => ({ contacts: await loadContacts(booking.id), progress: await loadProgress(booking.id) }),
    `${booking.id} ${booking.status}`,
  );
  // Every step also makes a notification.
  useEffect(() => onChange('notifications', undefined, () => void trip.again(true)), []);
  useEvery(30, () => void trip.again(true));

  if (!trip.data) return <Notice problem={trip.problem} loading={trip.loading} onRetry={() => void trip.again()} />;
  const { contacts, progress } = trip.data;
  if (!progress) return null;
  const started = booking.history.findLast(({ status }) => status === 'on_trip')?.at ?? null;
  return (
    <>
      <View style={[styles.card, s.card]}>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1 }}>
            {contacts?.driverName && <Line label="Driver" value={contacts.driverName} />}
            {contacts?.driverPhone && <Line label="Driver Number" value={contacts.driverPhone.replace('+91', '')} />}
          </View>
          {progress.driverPhoto && (
            <PrivatePicture
              folder="driver-photos"
              path={progress.driverPhoto}
              label="Photo of the driver"
              style={s.photo}
            />
          )}
        </View>
        {contacts?.driverName && (
          <>
            <Text style={s.title}>Trip Progress</Text>
            <TripSteps progress={progress} status={booking.status} startedAt={started} />
          </>
        )}
        {contacts?.driverPhone && (
          <View style={{ flexDirection: 'row', marginTop: 14 }}>
            <SmallButton
              title="Call Driver"
              icon="phone"
              color={C.teal}
              onPress={() => void call(contacts.driverPhone!)}
            />
          </View>
        )}
      </View>
      {progress.arrivingAt && booking.status !== 'payment_due' && <LiveLocation bookingId={booking.id} />}
    </>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, marginTop: 14 },
  title: { fontFamily: F.bold, fontSize: 15, color: C.text, marginTop: 16 },
  photo: { width: 64, height: 64, borderRadius: 32, backgroundColor: C.raised },
});
