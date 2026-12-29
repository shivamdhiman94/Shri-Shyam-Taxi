import { useState } from 'react';
import { Alert, View } from 'react-native';
import { loadPayments, takeBackPayment } from '../../api/admin';
import { Chip } from '../../components/BookingFilters';
import { Button } from '../../components/Button';
import { Header } from '../../components/Header';
import { Notice } from '../../components/Notice';
import { SmallButton } from '../../components/SmallButton';
import { useBack } from '../../components/useBack';
import { rupees } from '../../data/bookingRules';
import { confirm, useAction } from '../../data/useAction';
import { usePages } from '../../data/useLoad';
import { C } from '../../theme/colors';
import type { Payment } from '../../types';
import { PaymentCard } from '../MoneyScreens';

const methods = [
  { label: 'All', method: undefined },
  { label: 'Cash', method: 'cash' },
  { label: 'UPI', method: 'upi' },
] as const;

// Every recorded payment. New ones are recorded on the page of the booking.
export function AdminPayments({ onBack }: { onBack: () => void }) {
  useBack(onBack);
  const [method, setMethod] = useState<'cash' | 'upi' | undefined>();
  const list = usePages(async (last?: Payment) => {
    const { payments, more } = await loadPayments({ method, before: last?.at });
    return { items: payments, more };
  }, method);
  const { busy, run } = useAction();
  const takeBack = (payment: Payment, to: 'refunded' | 'void') =>
    confirm(
      to === 'refunded' ? 'Mark as refunded?' : 'Was this entered by mistake?',
      `${rupees(payment.amount)} for booking ${payment.booking} no longer counts as received. ` +
        `This cannot be undone.${to === 'refunded' ? ' The app does not send any money.' : ''}`,
      to === 'refunded' ? 'Refunded' : 'By mistake',
      () => void run('Not changed', () => takeBackPayment(payment.id, to), () => void list.again()),
    );
  const more = async () => {
    const problem = await list.loadMore();
    if (problem) Alert.alert('Could not load more', problem);
  };
  return (
    <>
      <Header title="Payments" onBack={onBack} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {methods.map((one) => (
          <Chip key={one.label} label={one.label} on={method === one.method} onPress={() => setMethod(one.method)} />
        ))}
      </View>
      <Notice
        problem={list.problem}
        loading={!list.items}
        onRetry={() => void list.again()}
        empty={list.items?.length === 0 && 'No payment recorded yet. Open a booking to record one.'}
      />
      {list.items?.map((payment) => (
        <PaymentCard key={payment.id} payment={payment}>
          {payment.status === 'received' && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
              <SmallButton title="Refunded" color={C.raised} onPress={() => !busy && takeBack(payment, 'refunded')} />
              <SmallButton title="Mistake" color={C.coral} onPress={() => !busy && takeBack(payment, 'void')} />
            </View>
          )}
        </PaymentCard>
      ))}
      {list.more && <Button title={list.adding ? 'Loading...' : 'Load More'} onPress={() => void more()} />}
    </>
  );
}
