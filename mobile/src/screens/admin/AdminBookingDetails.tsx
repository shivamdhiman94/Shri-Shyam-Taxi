import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { cancelAsAdmin, loadAdminBooking, loadAssignments, loadPayments } from '../../api/admin';
import { loadBooking } from '../../api/bookings';
import { openChat } from '../../api/chat';
import { loadContacts, loadProgress } from '../../api/trips';
import { toMobileNumber } from '../../auth/rules';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { Header } from '../../components/Header';
import { Line } from '../../components/Line';
import { LiveLocation } from '../../components/LiveLocation';
import { Notice } from '../../components/Notice';
import { call } from '../../components/ReceivedTrip';
import { SmallButton } from '../../components/SmallButton';
import { TripSteps } from '../../components/TripSteps';
import { useBack } from '../../components/useBack';
import { hasDriver, isActive, momentText, rupees, statusColor, statusLabel } from '../../data/bookingRules';
import { confirm, useAction } from '../../data/useAction';
import { useEvery, useLoad } from '../../data/useLoad';
import { vehicleName } from '../../data/vehicles';
import { C, F } from '../../theme/colors';
import { styles } from '../../theme/styles';
import { PaymentCard } from '../MoneyScreens';
import { Shares } from './AdminPayments';

type Props = { id: string; onChat: (chatId: string) => void; onBack: () => void };

async function loadAll(id: string) {
  const [booking, saved, assignments, { payments }] = await Promise.all([
    loadAdminBooking(id),
    loadBooking(id),
    loadAssignments(id),
    loadPayments({ bookingId: id }),
  ]);
  if (!booking || !saved) return null;
  const running = hasDriver(booking);
  const [progress, contacts] = running ? await Promise.all([loadProgress(id), loadContacts(id)]) : [null, null];
  return { booking, history: saved.history, assignments, payments, progress, contacts };
}

// An admin looks on and helps. The price, the driver and the payment are between the customer and the driver.
export function AdminBookingDetails({ id, onChat, onBack }: Props) {
  useBack(onBack);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const { busy, run } = useAction();
  const all = useLoad(() => loadAll(id), id);
  // Not while something is written.
  useEvery(30, () => {
    if (!cancelling) void all.again(true);
  });
  if (!all.data) {
    return (
      <>
        <Header title="Booking" onBack={onBack} />
        <Notice
          problem={all.problem}
          loading={all.loading}
          onRetry={() => void all.again()}
          empty="This booking was not found."
        />
      </>
    );
  }

  const { booking, history, assignments, payments, progress, contacts } = all.data;
  const { status, fare } = booking;
  const cancel = () => {
    if (!reason.trim()) return Alert.alert('Enter reason', 'Please enter the reason. The customer and the driver can read it.');
    confirm('Cancel this booking?', 'This cannot be undone.', 'Yes, cancel it', () =>
      void run(
        'Not cancelled',
        async () => {
          try {
            await cancelAsAdmin(id, reason.trim());
          } catch (error) {
            // Perhaps someone else was faster. Then the page shows it.
            void all.again(true);
            throw error;
          }
        },
        () => {
          setCancelling(false);
          setReason('');
          void all.again(true);
        },
      ),
    );
  };
  const message = (person: string) =>
    void run('Chat not opened', () => openChat('support', undefined, person), onChat);

  const canCancel = isActive(booking);
  const started = history.findLast((one) => one.status === 'on_trip')?.at ?? null;
  return (
    <>
      <Header title={`Booking ${booking.number}`} onBack={onBack} />
      <View style={[styles.card, s.card]}>
        <View style={s.top}>
          <Text style={s.title}>Trip</Text>
          <View style={[styles.pill, { backgroundColor: statusColor(booking) }]}>
            <Text style={styles.pillText}>{statusLabel[status]}</Text>
          </View>
        </View>
        <Line label="Pickup Location" value={booking.from} />
        <Line label="Drop Location" value={booking.to} />
        <Line label="Pickup" value={momentText(booking.pickupAt)} />
        {booking.returnAt && <Line label="Return" value={momentText(booking.returnAt)} />}
        <Line label="Trip Type" value={booking.trip} />
        <Line label="Vehicle Type" value={vehicleName(booking.vehicle)} />
        {booking.notes && <Line label="Notes" value={booking.notes} />}
        <Line label="Posted" value={momentText(booking.postedAt)} />
      </View>

      <View style={[styles.card, s.card]}>
        <Text style={s.title}>Customer</Text>
        <Line label="Name" value={booking.customer ?? (booking.customerPhone ? 'Not added yet' : 'Deleted account')} />
        <Line label="Mobile Number" value={toMobileNumber(booking.customerPhone ?? '')} />
        <View style={s.buttons}>
          {booking.customerPhone && (
            <SmallButton title="Call" icon="phone" color={C.teal} onPress={() => void call(booking.customerPhone!)} />
          )}
          <SmallButton
            title="Message"
            icon="ion:chatbubble-ellipses"
            onPress={() => message(booking.customerId)}
          />
        </View>
      </View>

      <View style={[styles.card, s.card]}>
        <Text style={s.title}>Driver</Text>
        {booking.driverId && fare !== null ? (
          <>
            <Line label="Name" value={booking.driver ?? 'Deleted account'} />
            {contacts?.driverPhone && <Line label="Mobile Number" value={toMobileNumber(contacts.driverPhone)} />}
            {booking.car && <Line label="Vehicle" value={booking.car} />}
            <Line label="Price" value={rupees(fare)} />
            {progress && <TripSteps progress={progress} status={status} startedAt={started} />}
            <View style={s.buttons}>
              {contacts?.driverPhone && (
                <SmallButton
                  title="Call"
                  icon="phone"
                  color={C.teal}
                  onPress={() => void call(contacts.driverPhone!)}
                />
              )}
              <SmallButton
                title="Message"
                icon="ion:chatbubble-ellipses"
                onPress={() => message(booking.driverId!)}
              />
            </View>
          </>
        ) : (
          <Text style={[styles.muted, { marginTop: 6 }]}>
            {status === 'pending' ? 'The customer has not chosen a driver yet.' : 'No driver'}
          </Text>
        )}
      </View>
      {progress?.arrivingAt && status !== 'payment_due' && <LiveLocation bookingId={id} />}

      {payments.length > 0 && (
        <>
          <Text style={[styles.sectionTitle, s.section]}>Payment</Text>
          {payments.map((payment) => (
            <PaymentCard key={payment.id} payment={payment}>
              <Shares payment={payment} />
            </PaymentCard>
          ))}
        </>
      )}

      <Text style={[styles.sectionTitle, s.section]}>History</Text>
      <View style={[styles.card, s.card, { marginTop: 0 }]}>
        {history.map((one, i, every) => (
          <View key={i} style={[s.step, i > 0 && s.line]}>
            <Text style={s.value}>{statusLabel[one.status]}</Text>
            <Text style={styles.muted}>{momentText(one.at)}</Text>
            {one.fare !== null && one.fare !== every[i - 1]?.fare && (
              <Text style={styles.muted}>Price: {rupees(one.fare)}</Text>
            )}
            {one.note && <Text style={styles.muted}>{one.note}</Text>}
          </View>
        ))}
      </View>
      {assignments.length > 0 && (
        <>
          <Text style={[styles.sectionTitle, s.section]}>Chosen Drivers</Text>
          <View style={[styles.card, s.card, { marginTop: 0 }]}>
            {assignments.map((one, i) => (
              <View key={i} style={[s.step, i > 0 && s.line]}>
                <Text style={s.value}>
                  {[one.driver, one.car].filter(Boolean).join(' • ')}
                </Text>
                <Text style={styles.muted}>
                  {momentText(one.at)}
                  {one.endedAt ? ` until ${momentText(one.endedAt)}` : ' until now'}
                </Text>
              </View>
            ))}
          </View>
        </>
      )}

      {canCancel && (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          style={s.cancel}
          onPress={() => {
            setReason('');
            setCancelling(!cancelling);
          }}
        >
          <Text style={[styles.link, { color: C.coral }]}>{cancelling ? 'Close' : 'Cancel Booking'}</Text>
        </Pressable>
      )}
      {canCancel && cancelling && (
        <>
          <FormField
            label="Reason"
            value={reason}
            onChangeText={setReason}
            placeholder="The customer and the driver can read this"
            maxLength={500}
          />
          <Button title={busy ? 'Please wait...' : 'Cancel Booking'} onPress={cancel} />
        </>
      )}
    </>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, marginTop: 14 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontFamily: F.bold, fontSize: 16.5, color: C.text },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  section: { marginTop: 22, marginBottom: 10 },
  step: { paddingVertical: 8, gap: 3 },
  line: { borderTopWidth: 1, borderTopColor: C.line },
  value: { fontFamily: F.semi, fontSize: 14.5, color: C.text },
  cancel: { alignSelf: 'center', marginTop: 20, padding: 8 },
});
