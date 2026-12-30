import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { cancelBooking, loadBooking } from '../api/bookings';
import { onChange } from '../api/live';
import type { Restored } from '../auth/auth';
import { toMobileNumber } from '../auth/rules';
import { AssignedDriver } from '../components/AssignedDriver';
import { Button } from '../components/Button';
import { FormField } from '../components/FormField';
import { Header } from '../components/Header';
import { Line } from '../components/Line';
import { Offers } from '../components/Offers';
import { OwnTrip } from '../components/OwnTrip';
import { PayCard } from '../components/PayCard';
import { ReceivedTrip } from '../components/ReceivedTrip';
import { ReportProblem } from '../components/ReportProblem';
import { Route } from '../components/Route';
import { SmallButton } from '../components/SmallButton';
import { Status } from '../components/Status';
import { useBack } from '../components/useBack';
import { canCancel, hasDriver, isActive, momentText, rupees, shortPlace, statusLabel } from '../data/bookingRules';
import { useEvery } from '../data/useLoad';
import { vehicleName } from '../data/vehicles';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Account, BookingDetails } from '../types';

type Props = {
  // The signed-in person: the customer who made the booking, or the driver they chose.
  account: Account;
  bookingId: string;
  checkLogin: () => Promise<Restored>;
  onChat: (booking: BookingDetails) => void;
  onBack: () => void;
};

// What the trip is waiting for, for the customer. The others see where it goes.
function headline({ own, status, driver, to }: BookingDetails) {
  if (!own) return shortPlace(to);
  const name = driver !== 'unknown' && driver?.name.split(' ')[0];
  return {
    pending: 'Choose your driver',
    confirmed: 'Your trip is confirmed',
    assigned: name ? `${name} is your driver` : 'Your driver is chosen',
    on_trip: 'You are on your way',
    payment_due: 'Please pay for your trip',
    completed: 'Trip completed',
    cancelled: 'Trip cancelled',
    expired: 'Trip expired',
  }[status];
}

export function BookingDetailsScreen({ account, bookingId, checkLogin, onChat, onBack }: Props) {
  const [booking, setBooking] = useState<BookingDetails | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // The text of the reason, or nothing while the person does not want to cancel.
  const [reason, setReason] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Something is written in a part of this page.
  const [writing, setWriting] = useState(false);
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
    if (reason === null && !writing) void load(true);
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
      <Header
        title={booking ? `Trip ${booking.number}` : 'Booking Details'}
        onBack={onBack}
        right={booking && <Status booking={booking} />}
      />
      {problem && (
        <View style={{ marginVertical: 16 }}>
          <Text style={[styles.muted, { textAlign: 'center' }]}>{problem}</Text>
          <Button title="Try again" onPress={() => void load()} />
        </View>
      )}
      {!booking && !problem && (
        <ActivityIndicator accessibilityLabel="Loading" color={C.gold} style={{ marginVertical: 24 }} />
      )}
      {booking && (
        <>
          <Text style={[styles.headline, s.headline]}>{headline(booking)}</Text>
          <Route
            from={{ label: `Pickup, ${momentText(booking.pickupAt)}`, place: booking.from }}
            to={{ label: 'Drop', place: booking.to }}
          />
          <View style={[styles.card, s.card]}>
            {booking.returnAt && <Line label="Return" value={momentText(booking.returnAt)} />}
            <Line label="Trip Type" value={booking.trip} />
            <Line label="Vehicle Type" value={vehicleName(booking.vehicle)} />
            {booking.notes && <Line label="Notes" value={booking.notes} />}
            {booking.own && (
              <>
                <Line label="Customer Name" value={account.name ?? 'Not added yet'} />
                <Line label="Mobile Number" value={toMobileNumber(account.phone ?? '')} />
              </>
            )}
          </View>
          <View style={s.fare}>
            <Text style={[styles.muted, { flexShrink: 1 }]}>
              {booking.fare !== null && booking.own && isActive(booking) ? 'Pay in the app after the trip' : 'Price'}
            </Text>
            <Text style={booking.fare !== null ? s.amount : s.value}>
              {booking.fare !== null
                ? rupees(booking.fare)
                : booking.status === 'pending'
                  ? 'Drivers send you their price'
                  : 'Not set'}
            </Text>
          </View>

          {!booking.own && (
            <ReceivedTrip
              booking={booking}
              onChanged={() => void load(true)}
              onChat={() => onChat(booking)}
              onGivenBack={onBack}
              onWriting={setWriting}
            />
          )}
          {booking.own && booking.status === 'pending' && (
            <Offers bookingId={booking.id} onChosen={() => void load(true)} />
          )}
          {booking.own && booking.status === 'payment_due' && (
            <PayCard booking={booking} onPaid={() => void load(true)} />
          )}
          {booking.own && hasDriver(booking) && (
            <View style={[styles.card, s.card, { overflow: 'hidden' }]}>
              <AssignedDriver driver={booking.driver} />
              {booking.driver !== null && booking.driver !== 'unknown' && booking.driver.model && (
                <Text style={styles.muted}>{booking.driver.model}</Text>
              )}
              <View style={s.chat}>
                <SmallButton
                  title="Chat"
                  icon="ion:chatbubble-ellipses"
                  onPress={() => onChat(booking)}
                />
              </View>
              <Image source={require('../../assets/app/car.png')} style={s.car} resizeMode="contain" />
            </View>
          )}
          {booking.own && hasDriver(booking) && <OwnTrip booking={booking} />}

          <Text style={[styles.sectionTitle, s.title]}>Status History</Text>
          <View style={[styles.card, s.card, { marginTop: 0 }]}>
            {booking.history.map(({ status, fare, note, at }, i, all) => (
              <View key={i} style={[s.step, i > 0 && s.line]}>
                <Text style={s.value}>{statusLabel[status]}</Text>
                <Text style={styles.muted}>{momentText(at)}</Text>
                {fare !== null && fare !== all[i - 1]?.fare && (
                  <Text style={[styles.muted, { marginTop: 4 }]}>Price: {rupees(fare)}</Text>
                )}
                {note && <Text style={[styles.muted, { marginTop: 4 }]}>{note}</Text>}
              </View>
            ))}
          </View>

          {/* Also about a driver who gave the trip back. */}
          {booking.history.some(({ status }) => status === 'assigned') && (
            <ReportProblem
              bookingId={booking.id}
              me={account.id}
              about={booking.own ? 'driver' : 'customer'}
              onWriting={setWriting}
            />
          )}

          {booking.own &&
            canCancel(booking) &&
            (reason === null ? (
              <Pressable accessibilityRole="button" hitSlop={8} style={s.cancel} onPress={() => setReason('')}>
                <Text style={[styles.link, { color: C.coral }]}>Cancel Booking</Text>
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
  card: { padding: 18, paddingTop: 12, marginTop: 18 },
  headline: { marginTop: 8, marginBottom: 20 },
  fare: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingTop: 16 },
  amount: { fontFamily: F.bold, fontSize: 27, letterSpacing: -0.8, color: C.text },
  car: { position: 'absolute', right: -26, bottom: 12, width: 190, height: 80 },
  value: { fontFamily: F.semi, fontSize: 14.5, color: C.text },
  chat: { flexDirection: 'row', marginTop: 14 },
  title: { marginTop: 22, marginBottom: 10 },
  step: { paddingVertical: 8 },
  line: { borderTopWidth: 1, borderTopColor: C.line },
  cancel: { alignSelf: 'center', marginTop: 20, padding: 8 },
});
