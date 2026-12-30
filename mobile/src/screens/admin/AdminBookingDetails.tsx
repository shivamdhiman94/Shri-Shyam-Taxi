import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  assignBooking,
  cancelAsAdmin,
  confirmBooking,
  loadAdminBooking,
  loadAssignments,
  loadPayments,
  loadSuppliers,
  recordPayment,
  setFare,
  unassignBooking,
} from '../../api/admin';
import { newId } from '../../api/action';
import { loadBooking } from '../../api/bookings';
import { openChat } from '../../api/chat';
import { loadProgress, takeStep } from '../../api/trips';
import { toMobileNumber } from '../../auth/rules';
import { Chip } from '../../components/BookingFilters';
import { Button } from '../../components/Button';
import { CrewChoice } from '../../components/CrewChoice';
import { FormField } from '../../components/FormField';
import { Header } from '../../components/Header';
import { Line } from '../../components/Line';
import { LiveLocation } from '../../components/LiveLocation';
import { Notice } from '../../components/Notice';
import { call } from '../../components/ReceivedTrip';
import { SmallButton } from '../../components/SmallButton';
import { TripSteps } from '../../components/TripSteps';
import { useBack } from '../../components/useBack';
import { momentText, rupees, statusColor, statusLabel } from '../../data/bookingRules';
import { confirm, useAction } from '../../data/useAction';
import { useEvery, useLoad } from '../../data/useLoad';
import { vehicleName } from '../../data/vehicles';
import { C, F } from '../../theme/colors';
import { styles } from '../../theme/styles';
import type { AdminBooking, PaymentForm } from '../../types';
import { PaymentCard } from '../MoneyScreens';

type Props = { id: string; onChat: (chatId: string) => void; onBack: () => void };

// What is open for writing. Only one thing at a time.
type Open = 'fare' | 'assign' | 'takeBack' | 'cancel' | 'payment' | null;

async function loadAll(id: string) {
  const [booking, saved, assignments, { payments }] = await Promise.all([
    loadAdminBooking(id),
    loadBooking(id),
    loadAssignments(id),
    loadPayments({ bookingId: id }),
  ]);
  if (!booking || !saved) return null;
  const running = ['assigned', 'on_trip'].includes(booking.status);
  return { booking, history: saved.history, assignments, payments, progress: running ? await loadProgress(id) : null };
}

export function AdminBookingDetails({ id, onChat, onBack }: Props) {
  useBack(onBack);
  const [open, setOpen] = useState<Open>(null);
  const [reason, setReason] = useState('');
  const { busy, run } = useAction();
  const all = useLoad(() => loadAll(id), id);
  // Not while something is written.
  useEvery(30, () => {
    if (!open) void all.again(true);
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

  const { booking, history, assignments, payments, progress } = all.data;
  const { status, fare } = booking;
  // Every change shows what the server has afterwards, also when it was refused because someone else was faster.
  const change = (title: string, work: () => Promise<unknown>) =>
    void run(
      title,
      async () => {
        try {
          await work();
        } catch (error) {
          void all.again(true);
          throw error;
        }
      },
      () => {
        setOpen(null);
        setReason('');
        void all.again(true);
      },
    );
  const show = (what: Open) => {
    setReason('');
    setOpen(open === what ? null : what);
  };
  const withReason = (title: string, text: string, work: () => Promise<unknown>) => {
    if (!reason.trim()) return Alert.alert('Enter reason', 'Please enter the reason. The customer can read it.');
    confirm(title, text, 'Yes, go on', () => change('Not changed', work));
  };
  const step = (what: 'start' | 'complete') =>
    confirm(
      what === 'start' ? 'Start this trip?' : 'Complete this trip?',
      'Normally the driver does this. It cannot be undone.',
      what === 'start' ? 'Start Trip' : 'Complete Trip',
      () => change('Not changed', () => takeStep(id, what)),
    );

  const canCancel = ['pending', 'confirmed', 'assigned', 'on_trip'].includes(status);
  const canPay = fare !== null && ['confirmed', 'assigned', 'on_trip', 'completed'].includes(status);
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
            onPress={() =>
              void run('Chat not opened', () => openChat('support', undefined, booking.customerId), onChat)
            }
          />
        </View>
      </View>

      <View style={[styles.card, s.card]}>
        <Text style={s.title}>Fare</Text>
        <Line label="Fare" value={fare === null ? 'Not set yet' : rupees(fare)} />
        {fare !== null && <Line label="Recorded as paid" value={rupees(booking.received)} />}
        {status === 'pending' && (
          <FareForm
            title="Confirm Booking"
            old={null}
            busy={busy}
            onSave={(amount) =>
              confirm(
                'Confirm this booking?',
                `The customer sees the fare of ${rupees(amount)}.`,
                'Confirm Booking',
                () => change('Not confirmed', () => confirmBooking(id, amount)),
              )
            }
          />
        )}
        {['confirmed', 'assigned', 'on_trip'].includes(status) && (
          <View style={s.buttons}>
            <SmallButton title="Change Fare" icon="currency-inr" onPress={() => show('fare')} />
          </View>
        )}
        {open === 'fare' && (
          <FareForm
            title="Save Fare"
            old={fare}
            busy={busy}
            onSave={(amount) => change('Not saved', () => setFare(id, amount, fare))}
          />
        )}
      </View>

      {['confirmed', 'assigned', 'on_trip'].includes(status) && (
        <View style={[styles.card, s.card]}>
          <Text style={s.title}>Supplier and Driver</Text>
          <Line label="Supplier" value={booking.supplier ?? 'Not assigned yet'} />
          {booking.supplier && <Line label="Driver" value={booking.driver ?? 'Not assigned yet'} />}
          {booking.car && <Line label="Vehicle" value={booking.car} />}
          {progress && booking.driver && <TripSteps progress={progress} status={status} startedAt={started} />}
          <View style={s.buttons}>
            {status !== 'on_trip' && (
              <SmallButton
                title={booking.supplier ? 'Change' : 'Assign Supplier'}
                icon="account-switch"
                onPress={() => show('assign')}
              />
            )}
            {status === 'assigned' && (
              <SmallButton title="Take Back" color={C.raised} onPress={() => show('takeBack')} />
            )}
            {status === 'assigned' && booking.driver && (
              <SmallButton title="Start Trip" color={C.teal} onPress={() => step('start')} />
            )}
            {status === 'on_trip' && (
              <SmallButton title="Complete Trip" color={C.teal} onPress={() => step('complete')} />
            )}
          </View>
          {open === 'assign' && (
            <Assign
              booking={booking}
              busy={busy}
              onSave={(supplier, driver, car) =>
                change('Not assigned', () => assignBooking(id, supplier, driver, car))
              }
            />
          )}
          {open === 'takeBack' && (
            <Reason
              value={reason}
              onChange={setReason}
              button={busy ? 'Please wait...' : 'Take Back Booking'}
              onSave={() =>
                withReason('Take this booking back?', 'It waits for a supplier again.', () =>
                  unassignBooking(id, reason.trim()),
                )
              }
            />
          )}
        </View>
      )}
      {progress?.arrivingAt && <LiveLocation bookingId={id} />}

      {(canPay || payments.length > 0) && (
        <>
          <Text style={[styles.sectionTitle, s.section]}>Payments</Text>
          {payments.length === 0 && <Text style={styles.muted}>No payment recorded yet</Text>}
          {payments.map((payment) => (
            <PaymentCard key={payment.id} payment={payment} />
          ))}
          {canPay && booking.received < fare! && open !== 'payment' && (
            <Button title="Record Payment" onPress={() => show('payment')} />
          )}
          {open === 'payment' && (
            <PaymentEntry
              left={fare! - booking.received}
              busy={busy}
              onSave={(form, requestId) => change('Not recorded', () => recordPayment(id, requestId, form))}
            />
          )}
        </>
      )}

      <Text style={[styles.sectionTitle, s.section]}>History</Text>
      <View style={[styles.card, s.card, { marginTop: 0 }]}>
        {history.map((one, i, every) => (
          <View key={i} style={[s.step, i > 0 && s.line]}>
            <Text style={s.value}>{statusLabel[one.status]}</Text>
            <Text style={styles.muted}>{momentText(one.at)}</Text>
            {one.fare !== null && one.fare !== every[i - 1]?.fare && (
              <Text style={styles.muted}>Fare: {rupees(one.fare)}</Text>
            )}
            {one.note && <Text style={styles.muted}>{one.note}</Text>}
          </View>
        ))}
      </View>
      {assignments.length > 0 && (
        <>
          <Text style={[styles.sectionTitle, s.section]}>Assignments</Text>
          <View style={[styles.card, s.card, { marginTop: 0 }]}>
            {assignments.map((one, i) => (
              <View key={i} style={[s.step, i > 0 && s.line]}>
                <Text style={s.value}>
                  {[one.supplier, one.driver ?? 'No driver', one.car].filter(Boolean).join(' • ')}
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
        <Pressable accessibilityRole="button" hitSlop={8} style={s.cancel} onPress={() => show('cancel')}>
          <Text style={[styles.link, { color: C.coral }]}>
            {status === 'pending' ? 'Reject Booking' : 'Cancel Booking'}
          </Text>
        </Pressable>
      )}
      {open === 'cancel' && (
        <Reason
          value={reason}
          onChange={setReason}
          button={busy ? 'Please wait...' : status === 'pending' ? 'Reject Booking' : 'Cancel Booking'}
          onSave={() =>
            withReason('Cancel this booking?', 'This cannot be undone.', () => cancelAsAdmin(id, reason.trim()))
          }
        />
      )}
    </>
  );
}

// Zero when it is not an amount.
export const amountOf = (text: string) => (/^\d{1,7}(\.\d{1,2})?$/.test(text.trim()) ? Number(text) : 0);

type FareProps = { title: string; old: number | null; busy: boolean; onSave: (amount: number) => void };
function FareForm({ title, old, busy, onSave }: FareProps) {
  const [text, setText] = useState(old === null ? '' : String(old));
  const save = () => {
    const amount = amountOf(text);
    if (!amount) return Alert.alert('Enter fare', 'Please enter the fare in rupees, for example 2500.');
    onSave(amount);
  };
  return (
    <>
      <FormField
        label="Fare in ₹"
        value={text}
        onChangeText={setText}
        placeholder="Enter the fare"
        keyboardType="decimal-pad"
        maxLength={10}
      />
      <Button title={busy ? 'Please wait...' : title} onPress={save} />
    </>
  );
}

type ReasonProps = { value: string; onChange: (text: string) => void; button: string; onSave: () => void };
function Reason({ value, onChange, button, onSave }: ReasonProps) {
  return (
    <>
      <FormField
        label="Reason"
        value={value}
        onChangeText={onChange}
        placeholder="The customer can read this"
        maxLength={500}
      />
      <Button title={button} onPress={onSave} />
    </>
  );
}

type AssignProps = {
  booking: AdminBooking;
  busy: boolean;
  onSave: (supplier: string, driver: string | null, car: string | null) => void;
};
function Assign({ booking, busy, onSave }: AssignProps) {
  const suppliers = useLoad(async () => (await loadSuppliers('approved')).filter(({ blocked }) => !blocked));
  const [supplierId, setSupplierId] = useState(booking.supplierId);
  return (
    <>
      <Text style={s.label}>Supplier</Text>
      <Notice
        problem={suppliers.problem}
        loading={!suppliers.data}
        onRetry={() => void suppliers.again()}
        empty={suppliers.data?.length === 0 && 'There is no approved supplier yet.'}
      />
      <View style={s.chips}>
        {suppliers.data?.map((one) => (
          <Chip
            key={one.id}
            label={`${one.business}, ${one.city}`}
            on={one.id === supplierId}
            onPress={() => setSupplierId(one.id)}
          />
        ))}
      </View>
      {supplierId && (
        <CrewChoice
          key={supplierId}
          bookingId={booking.id}
          wanted={booking.vehicle}
          supplierId={supplierId}
          now={
            supplierId === booking.supplierId
              ? { driverId: booking.driverId, carId: booking.carId }
              : { driverId: null, carId: null }
          }
          optional
          busy={busy}
          onSave={(driver, car) => onSave(supplierId, driver, car)}
        />
      )}
    </>
  );
}

type EntryProps = { left: number; busy: boolean; onSave: (form: PaymentForm, requestId: string) => void };
function PaymentEntry({ left, busy, onSave }: EntryProps) {
  // The same for every try of this form, so that a payment is never recorded twice.
  const [requestId] = useState(newId);
  const [form, setForm] = useState<PaymentForm>({ amount: String(left), method: 'cash', reference: '' });
  const set = (change: Partial<PaymentForm>) => setForm({ ...form, ...change });
  const save = () => {
    const amount = amountOf(form.amount);
    if (!amount) return Alert.alert('Enter amount', 'Please enter the amount in rupees.');
    if (amount > left) return Alert.alert('Check amount', `Only ${rupees(left)} is left to pay.`);
    if (form.method === 'upi' && !/^[A-Za-z0-9]{6,35}$/.test(form.reference.trim())) {
      return Alert.alert('Enter UPI reference', 'Please enter the reference number of the UPI payment.');
    }
    confirm(
      'Record this payment?',
      `${rupees(amount)} ${form.method === 'cash' ? 'in cash' : 'by UPI'}. Only record money that was really received.`,
      'Record',
      () => onSave(form, requestId),
    );
  };
  return (
    <>
      <View style={[s.chips, { marginTop: 14 }]}>
        <Chip label="Cash" on={form.method === 'cash'} onPress={() => set({ method: 'cash' })} />
        <Chip label="UPI" on={form.method === 'upi'} onPress={() => set({ method: 'upi' })} />
      </View>
      <FormField
        label="Amount in ₹"
        value={form.amount}
        onChangeText={(amount) => set({ amount })}
        keyboardType="decimal-pad"
        maxLength={10}
      />
      {form.method === 'upi' && (
        <FormField
          label="UPI Reference"
          value={form.reference}
          onChangeText={(reference) => set({ reference })}
          placeholder="Reference number"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={35}
        />
      )}
      <Button title={busy ? 'Saving...' : 'Save Payment'} onPress={save} />
    </>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, marginTop: 14 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontFamily: F.bold, fontSize: 16.5, color: C.text },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  label: { fontFamily: F.semi, fontSize: 14.5, color: C.text, marginTop: 16, marginBottom: 8 },
  section: { marginTop: 22, marginBottom: 10 },
  step: { paddingVertical: 8, gap: 3 },
  line: { borderTopWidth: 1, borderTopColor: C.line },
  value: { fontFamily: F.semi, fontSize: 14.5, color: C.text },
  cancel: { alignSelf: 'center', marginTop: 20, padding: 8 },
});
