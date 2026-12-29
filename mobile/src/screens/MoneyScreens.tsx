import { useState, type ReactNode } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { loadPayments } from '../api/admin';
import { loadEarnings } from '../api/trips';
import { Button } from '../components/Button';
import { Header } from '../components/Header';
import { Notice } from '../components/Notice';
import { isGoodRange, RangeChooser, rangeOf } from '../components/RangeChooser';
import { useBack } from '../components/useBack';
import { momentText, rupees } from '../data/bookingRules';
import { useLoad, usePages } from '../data/useLoad';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Payment } from '../types';

export const paymentText: Record<Payment['status'], string> = {
  received: 'Received',
  refunded: 'Refunded',
  void: 'Entered by mistake',
};

// The payments that were recorded for the bookings of a customer.
export function TransactionsScreen({ onBack }: { onBack: () => void }) {
  useBack(onBack);
  const list = usePages(async (last?: Payment) => {
    const { payments, more } = await loadPayments({ before: last?.at });
    return { items: payments, more };
  });
  const more = async () => {
    const problem = await list.loadMore();
    if (problem) Alert.alert('Could not load more', problem);
  };
  return (
    <>
      <Header title="Transactions" onBack={onBack} />
      <Notice
        problem={list.problem}
        loading={!list.items}
        onRetry={() => void list.again()}
        empty={list.items?.length === 0 && 'No payments recorded yet'}
      />
      {list.items?.map((payment) => <PaymentCard key={payment.id} payment={payment} />)}
      {list.more && <Button title={list.adding ? 'Loading...' : 'Load More'} onPress={() => void more()} />}
    </>
  );
}

export function PaymentCard({ payment, children }: { payment: Payment; children?: ReactNode }) {
  return (
    <View style={[styles.card, s.card]}>
      <View style={s.row}>
        <Text style={s.title}>ID:{payment.booking}</Text>
        <Text style={[s.amount, payment.status !== 'received' && { color: C.muted }]}>{rupees(payment.amount)}</Text>
      </View>
      <Text style={styles.muted}>
        {payment.method === 'cash' ? 'Cash' : 'UPI'}
        {payment.reference && ` • ${payment.reference}`} • {paymentText[payment.status]}
      </Text>
      <Text style={styles.muted}>{momentText(payment.at)}</Text>
      {payment.note && <Text style={styles.muted}>{payment.note}</Text>}
      {children}
    </View>
  );
}

// The completed trips of a supplier.
export function EarningsScreen({ onBack }: { onBack: () => void }) {
  useBack(onBack);
  const [range, setRange] = useState(() => rangeOf('This month'));
  const good = isGoodRange(range);
  const list = useLoad(
    async () => (good ? loadEarnings(range.from, range.to) : []),
    `${range.from} ${range.to}`,
  );
  const sum = (of: 'fare' | 'received') => list.data?.reduce((all, one) => all + one[of], 0) ?? 0;
  return (
    <>
      <Header title="Earnings" onBack={onBack} />
      <RangeChooser range={range} onChange={setRange} />
      {!good ? (
        <Text style={[styles.muted, { marginTop: 24, textAlign: 'center' }]}>
          Please choose two dates. "To" must not be before "From".
        </Text>
      ) : (
        <>
          {list.data && (
            <View style={[styles.card, s.card]}>
              <View style={s.row}>
                <Text style={s.title}>Completed trips</Text>
                <Text style={s.title}>{list.data.length}</Text>
              </View>
              <View style={s.row}>
                <Text style={s.title}>Fares of these trips</Text>
                <Text style={s.amount}>{rupees(sum('fare'))}</Text>
              </View>
              <View style={s.row}>
                <Text style={s.title}>Recorded as paid</Text>
                <Text style={s.amount}>{rupees(sum('received'))}</Text>
              </View>
            </View>
          )}
          <Notice
            problem={list.problem}
            loading={!list.data}
            onRetry={() => void list.again()}
            empty={list.data?.length === 0 && 'No completed trips in this time'}
          />
          {list.data?.map((one) => (
            <View key={one.number} style={[styles.card, s.card]}>
              <View style={s.row}>
                <Text style={s.title}>ID:{one.number}</Text>
                <Text style={s.amount}>{rupees(one.fare)}</Text>
              </View>
              <Text style={styles.muted}>{momentText(one.completedAt)}</Text>
              {one.driver && <Text style={styles.muted}>Driver: {one.driver}</Text>}
              <Text style={[styles.muted, one.received < one.fare && { color: C.red }]}>
                {one.received >= one.fare ? 'Paid' : `${rupees(one.received)} recorded as paid`}
              </Text>
            </View>
          ))}
        </>
      )}
    </>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, marginTop: 14, gap: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  title: { flexShrink: 1, fontFamily: F.semi, fontSize: 14.5, color: C.text },
  amount: { fontFamily: F.bold, fontSize: 15.5, color: C.greenDeep },
});
