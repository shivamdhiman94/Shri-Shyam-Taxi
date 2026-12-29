import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { cancelBooking, loadBooking } from '../api/bookings';
import { onChange } from '../api/live';
import type { Restored } from '../auth/auth';
import { toMobileNumber } from '../auth/rules';
import { AssignedDriver } from '../components/AssignedDriver';
import { Button } from '../components/Button';
import { FormField } from '../components/FormField';
import { Header } from '../components/Header';
import { Line } from '../components/Line';
import { OwnTrip } from '../components/OwnTrip';
import { ReceivedTrip } from '../components/ReceivedTrip';
import { SmallButton } from '../components/SmallButton';
import { useBack } from '../components/useBack';
import { canCancel, isActive, momentText, rupees, statusColor, statusLabel } from '../data/bookingRules';
import { useEvery } from '../data/useLoad';
import { vehicleName } from '../data/vehicles';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Account, BookingDetails } from '../types';

type Props = {
  // The signed-in person: the customer who made the booking, or the supplier or driver who got it.
  account: Account;
  bookingId: string;
  checkLogin: () => Promise<Restored>;
  onChat: (booking: BookingDetails) => void;
  onBack: () => void;
};

export function BookingDetailsScreen({ account, bookingId, checkLogin, onChat, onBack }: Props) {
  const [booking, setBooking] = useState<BookingDetails | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // The text of the reason, or nothing while the person does not want to cancel.
  const [reason, setReason] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const waiting = useRef(false);
  const open = useRef(true);
  useBack(onBack);

  const load = async (quiet = false) => {
    if (!quiet) setProblem(null);
    try {
      const [found] = await Promise.all([loadBooking(bookingId), checkLogin()]);
      if (!open.current) return null;
      setBooking(found);
      setProblem(found ? null : 'You can no longer see this booking.');
      return found;
    } catch (error) {
      if (open.current && !quiet) setProblem((error as Error).message);
      return null;
    }
  };
  useEffect(() => {
    open.current = true;
    void load();
    const end = onChange('notifications', undefined, () => void load(true));
    return () => {
      open.current = false;
      end();
    };
  }, [bookingId]);
  // Not while the person types a reason: nothing should move then.
  useEvery(30, () => {
    if (reason === null) void load(true);
  });

  const cancel = async () => {
    if (waiting.current || !reason) return;
    waiting.current = true;
    setBusy(true);
    let message: string | null = null;
    try {
      await cancelBooking(bookingId, reason);
    } catch (error) {
      ({ message } = error as Error);
    }
    const now = await load();
    waiting.current = false;
    if (!open.current) return;
    setBusy(false);
    // An earlier try may have arrived although its answer got lost.
    if (!message || now?.status === 'cancelled') {
      setReason(null);
      Alert.alert('Booking cancelled', `Your booking ${booking?.number} is cancelled.`);
    } else {
      Alert.alert('Not cancelled', message);
    }
  };
  const ask = () => {
    if (!reason?.trim()) {
      Alert.alert('Enter reason', 'Please tell us why you want to cancel.');
      return;
    }
    Alert.alert('Cancel this booking?', `Booking ${booking?.number} will be cancelled. This cannot be undone.`, [
      { text: 'Keep Booking', style: 'cancel' },
      { text: 'Cancel Booking', style: 'destructive', onPress: () => void cancel() },
    ]);
  };

  return (
    <>
      <Header title="Booking Details" onBack={onBack} />
      {problem && (
        <View style={{ marginVertical: 16 }}>
          <Text style={[styles.muted, { textAlign: 'center' }]}>{problem}</Text>
          <Button title="Try again" onPress={() => void load()} />
        </View>
      )}
      {!booking && !problem && (
        <ActivityIndicator accessibilityLabel="Loading" color={C.orange} style={{ marginVertical: 24 }} />
      )}
      {booking && (
        <>
          <View style={[styles.card, s.card]}>
            <View style={s.top}>
              <Text style={s.id}>ID:{booking.number}</Text>
              <View style={[styles.pill, { backgroundColor: statusColor(booking) }]}>
                <Text style={styles.pillText}>{statusLabel[booking.status]}</Text>
              </View>
            </View>
            <Line label="Pickup Location" value={booking.from} />
            <Line label="Drop Location" value={booking.to} />
            <Line label="Pickup" value={momentText(booking.pickupAt)} />
            {booking.returnAt && <Line label="Return" value={momentText(booking.returnAt)} />}
            <Line label="Trip Type" value={booking.trip} />
            <Line label="Vehicle Type" value={vehicleName(booking.vehicle)} />
            {booking.fare !== null && <Line label="Fare" value={rupees(booking.fare)} />}
            {booking.status === 'pending' && <Line label="Fare" value="After confirmation" />}
            {booking.notes && <Line label="Notes" value={booking.notes} />}
            {booking.own && (
              <>
                <Line label="Customer Name" value={account.name ?? 'Not added yet'} />
                <Line label="Mobile Number" value={toMobileNumber(account.phone ?? '')} />
              </>
            )}
          </View>

          {!booking.own && (
            <ReceivedTrip
              booking={booking}
              role={account.role}
              onChanged={() => void load(true)}
              onChat={() => onChat(booking)}
            />
          )}
          {booking.own && isActive(booking) && (
            <View style={[styles.card, s.card]}>
              <AssignedDriver driver={booking.driver} />
              {booking.driver !== null && booking.driver !== 'unknown' && booking.driver.model && (
                <Line label="Vehicle" value={booking.driver.model} />
              )}
              <View style={s.chat}>
                <SmallButton
                  title={booking.driver ? 'Chat' : 'Chat with Support'}
                  icon="ion:chatbubble-ellipses"
                  onPress={() => onChat(booking)}
                />
              </View>
            </View>
          )}
          {booking.own && ['assigned', 'on_trip'].includes(booking.status) && (
            <OwnTrip booking={booking} />
          )}

          <Text style={[styles.sectionTitle, s.title]}>Status History</Text>
          <View style={[styles.card, s.card, { marginTop: 0 }]}>
            {booking.history.map(({ status, fare, note, at }, i, all) => (
              <View key={i} style={[s.step, i > 0 && s.line]}>
                <Text style={s.value}>{statusLabel[status]}</Text>
                <Text style={styles.muted}>{momentText(at)}</Text>
                {fare !== null && fare !== all[i - 1]?.fare && (
                  <Text style={[styles.muted, { marginTop: 4 }]}>Fare: {rupees(fare)}</Text>
                )}
                {note && <Text style={[styles.muted, { marginTop: 4 }]}>{note}</Text>}
              </View>
            ))}
          </View>

          {booking.own &&
            canCancel(booking) &&
            (reason === null ? (
              <Pressable accessibilityRole="button" hitSlop={8} style={s.cancel} onPress={() => setReason('')}>
                <Text style={[styles.link, { color: C.red }]}>Cancel Booking</Text>
              </Pressable>
            ) : (
              <>
                <FormField
                  label="Reason for cancelling"
                  value={reason}
                  onChangeText={setReason}
                  editable={!busy}
                  placeholder="Enter your reason"
                  maxLength={500}
                />
                <Button title={busy ? 'Cancelling...' : 'Cancel Booking'} onPress={ask} />
              </>
            ))}
        </>
      )}
    </>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, marginTop: 14 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  id: { fontFamily: F.bold, fontSize: 17, color: C.text },
  value: { fontFamily: F.semi, fontSize: 14.5, color: C.text },
  chat: { flexDirection: 'row', marginTop: 14 },
  title: { marginTop: 22, marginBottom: 10 },
  step: { paddingVertical: 8 },
  line: { borderTopWidth: 1, borderTopColor: C.border },
  cancel: { alignSelf: 'center', marginTop: 20, padding: 8 },
});
