import { Alert } from 'react-native';
import { loadPayments } from '../../api/admin';
import { Button } from '../../components/Button';
import { Header } from '../../components/Header';
import { Line } from '../../components/Line';
import { Notice } from '../../components/Notice';
import { useBack } from '../../components/useBack';
import { rupees } from '../../data/bookingRules';
import { usePages } from '../../data/useLoad';
import type { Payment } from '../../types';
import { PaymentCard } from '../MoneyScreens';

// Every payment, and how it is divided. Nobody can enter or change one in the app.
export function AdminPayments({ onBack }: { onBack: () => void }) {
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
      <Header title="Payments" onBack={onBack} />
      <Notice
        problem={list.problem}
        loading={!list.items}
        onRetry={() => void list.again()}
        empty={list.items?.length === 0 && 'No payments yet'}
      />
      {list.items?.map((payment) => (
        <PaymentCard key={payment.id} payment={payment}>
          <Shares payment={payment} />
        </PaymentCard>
      ))}
      {list.more && <Button title={list.adding ? 'Loading...' : 'Load More'} onPress={() => void more()} />}
    </>
  );
}

export function Shares({ payment: { fee, driverAmount } }: { payment: Payment }) {
  if (fee === null || driverAmount === null) return null;
  return (
    <>
      <Line label="Platform fee" value={rupees(fee)} />
      <Line label="For the driver" value={rupees(driverAmount)} />
    </>
  );
}
