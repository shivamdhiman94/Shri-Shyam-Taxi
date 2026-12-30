import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { loadOpenBooking, loadRules, makeOffer, withdrawOffer } from '../api/market';
import { Button } from '../components/Button';
import { FormField } from '../components/FormField';
import { Header } from '../components/Header';
import { Line } from '../components/Line';
import { Notice } from '../components/Notice';
import { Route } from '../components/Route';
import { useBack } from '../components/useBack';
import { momentText, rupees, shortPlace } from '../data/bookingRules';
import { confirm, useAction } from '../data/useAction';
import { useEvery, useLoad } from '../data/useLoad';
import { vehicleName } from '../data/vehicles';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';

type Props = {
  bookingId: string;
  // The booking is not open for this driver any more, perhaps because the customer chose them.
  onClosed: () => void;
  onBack: () => void;
};

// One open booking, where a driver offers a price, changes it or takes it back.
export function OfferScreen({ bookingId, onClosed, onBack }: Props) {
  useBack(onBack);
  const all = useLoad(async () => {
    const [booking, rules] = await Promise.all([loadOpenBooking(bookingId), loadRules()]);
    if (!booking) onClosed();
    return booking && { booking, fee: rules.platform_fee };
  }, bookingId);
  // Nothing until the driver writes something. Then the saved offer stands in the fields.
  const [price, setPrice] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const { busy, run } = useAction();
  useEvery(20, () => void all.again(true));
  if (!all.data) {
    return (
      <>
        <Header title="Open Booking" onBack={onBack} />
        <Notice problem={all.problem} loading={all.loading} onRetry={() => void all.again()} />
      </>
    );
  }
  const { booking, fee } = all.data;
  const priceText = price ?? (booking.myPrice === null ? '' : String(booking.myPrice));
  const amount = /^\d{1,7}$/.test(priceText.trim()) ? Number(priceText) : 0;
  const done = () => {
    setPrice(null);
    setNote(null);
    void all.again(true);
  };
  const send = () => {
    if (amount <= fee) {
      return Alert.alert('Enter your price', `Please enter the whole price of the trip, more than ${rupees(fee)}.`);
    }
    void run(
      'Offer not sent',
      () => makeOffer(bookingId, amount, note ?? booking.myNote ?? ''),
      () => {
        done();
        Alert.alert('Offer sent', 'The customer gets a message now. If they choose you, you get their number.');
      },
    );
  };
  const withdraw = () =>
    confirm('Take your offer back?', 'The customer can no longer choose you.', 'Take Back', () =>
      void run('Not changed', () => withdrawOffer(bookingId), done),
    );
  return (
    <>
      <Header title={`Booking ${booking.number}`} onBack={onBack} />
      <Text style={[styles.headline, { marginTop: 8, marginBottom: 20 }]}>{shortPlace(booking.to)}</Text>
      <Route
        from={{ label: `Pickup, ${momentText(booking.pickupAt)}`, place: booking.from }}
        to={{ label: 'Drop', place: booking.to }}
      />
      <View style={[styles.card, s.card]}>
        {booking.returnAt && <Line label="Return" value={momentText(booking.returnAt)} />}
        <Line label="Trip Type" value={booking.trip} />
        <Line label="Vehicle Type" value={vehicleName(booking.vehicle)} />
        {booking.notes && <Line label="Notes" value={booking.notes} />}
        <Line label="Offers so far" value={String(booking.offers)} />
      </View>

      <View style={[styles.card, s.card]}>
        <Text style={s.title}>
          {booking.myPrice === null ? 'Your offer' : `Your offer: ${rupees(booking.myPrice)}`}
        </Text>
        <FormField
          inCard
          label="Price for the whole trip in ₹"
          value={priceText}
          onChangeText={setPrice}
          placeholder="For example 2500"
          keyboardType="number-pad"
          maxLength={7}
        />
        <FormField
          inCard
          label="Note (optional)"
          value={note ?? booking.myNote ?? ''}
          onChangeText={setNote}
          placeholder="For example: AC car, toll included"
          maxLength={200}
        />
        <Text style={[styles.muted, { marginTop: 14 }]}>
          {amount > fee
            ? `The customer pays ${rupees(amount)} in the app. Platform fee ${rupees(fee)}. You get ${rupees(amount - fee)}.`
            : `The platform keeps ${rupees(fee)} of each completed trip. There is no other charge.`}
        </Text>
        <Button
          title={busy ? 'Please wait...' : booking.myPrice === null ? 'Send Offer' : 'Change Offer'}
          onPress={send}
        />
        {booking.myPrice !== null && (
          <Pressable accessibilityRole="button" hitSlop={8} style={s.link} onPress={withdraw}>
            <Text style={[styles.link, { color: C.coral }]}>Take Offer Back</Text>
          </Pressable>
        )}
      </View>
    </>
  );
}

const s = StyleSheet.create({
  card: { padding: 18, marginTop: 18 },
  title: { fontFamily: F.bold, fontSize: 17, color: C.text },
  link: { alignSelf: 'center', marginTop: 14, padding: 8 },
});
