import { StyleSheet, Text, View } from 'react-native';
import { loadRules, payTest } from '../api/market';
import { rupees } from '../data/bookingRules';
import { confirm, useAction } from '../data/useAction';
import { useLoad } from '../data/useLoad';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { BookingDetails } from '../types';
import { Button } from './Button';
import { Notice } from './Notice';

// The trip has ended and the customer pays in the app. The trip is completed only after that.
export function PayCard({ booking, onPaid }: { booking: BookingDetails; onPaid: () => void }) {
  const rules = useLoad(loadRules);
  const { busy, run } = useAction();
  const price = rupees(booking.fare ?? 0);
  const pay = () =>
    confirm(`Pay ${price}?`, 'This is a test. No real money is taken.', 'Pay', () =>
      void run('Not paid', () => payTest(booking.id), onPaid),
    );
  return (
    <View style={[styles.card, s.card]}>
      <Text style={s.title}>Your trip has ended</Text>
      <Text style={[styles.muted, { marginTop: 6 }]}>
        Please pay {price} here in the app. There is no extra charge for you. Do not pay the driver directly.
      </Text>
      {rules.data ? (
        rules.data.test_payments ? (
          <Button title={busy ? 'Please wait...' : `Pay ${price} (Test)`} onPress={pay} />
        ) : (
          <Text style={s.soon}>Online payment is not ready yet. Please contact support.</Text>
        )
      ) : (
        <Notice problem={rules.problem} loading onRetry={() => void rules.again()} />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { padding: 18, marginTop: 18, borderWidth: 1, borderColor: C.gold },
  title: { fontFamily: F.bold, fontSize: 17, color: C.text },
  soon: { fontFamily: F.semi, fontSize: 14.5, lineHeight: 21, color: C.gold, marginTop: 14 },
});
