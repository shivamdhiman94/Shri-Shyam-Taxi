import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { decideSupplier, loadPeople, loadSuppliers, setPersonStatus } from '../../api/admin';
import { openChat } from '../../api/chat';
import { toMobileNumber } from '../../auth/rules';
import { Chip } from '../../components/BookingFilters';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { Header } from '../../components/Header';
import { Line } from '../../components/Line';
import { Notice } from '../../components/Notice';
import { call } from '../../components/ReceivedTrip';
import { Segment } from '../../components/Segment';
import { SmallButton } from '../../components/SmallButton';
import { useBack } from '../../components/useBack';
import { momentText } from '../../data/bookingRules';
import { confirm, useAction } from '../../data/useAction';
import { useLoad, usePages } from '../../data/useLoad';
import { C, F } from '../../theme/colors';
import { styles } from '../../theme/styles';
import type { Person, SupplierRecord, SupplierStatus } from '../../types';

type Props = { me: string; first: PeopleTab; onChat: (chatId: string) => void; onBack: () => void };
export type PeopleTab = 'People' | 'Suppliers';
const tabs: PeopleTab[] = ['People', 'Suppliers'];

export function AdminPeople({ me, first, onChat, onBack }: Props) {
  useBack(onBack);
  const [tab, setTab] = useState(first);
  return (
    <>
      <Header title="Users" onBack={onBack} />
      <Segment options={tabs} value={tab} onChange={setTab} />
      {tab === 'People' ? <People me={me} onChat={onChat} /> : <Suppliers me={me} onChat={onChat} />}
    </>
  );
}

type ListProps = { me: string; onChat: (chatId: string) => void };

// Everyone with an account. Blocking ends their access at once.
function People({ me, onChat }: ListProps) {
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setSearch(text), 400);
    return () => clearTimeout(timer);
  }, [text]);
  const list = usePages(async (last?: Person) => {
    const { people, more } = await loadPeople(search, last?.since);
    return { items: people, more };
  }, search);
  const { busy, run } = useAction();
  const setStatus = (person: Person) => {
    const block = person.status === 'active';
    const who = person.name ?? toMobileNumber(person.phone ?? '');
    confirm(
      block ? 'Block this account?' : 'Unblock this account?',
      block ? `${who} can no longer use the app.` : `${who} can use the app again.`,
      block ? 'Block' : 'Unblock',
      () =>
        void run(
          'Not changed',
          () => setPersonStatus(person.id, block ? 'blocked' : 'active'),
          () => void list.again(),
        ),
    );
  };
  const more = async () => {
    const problem = await list.loadMore();
    if (problem) Alert.alert('Could not load more', problem);
  };
  return (
    <>
      <FormField label="Search" value={text} onChangeText={setText} placeholder="Name or mobile number" />
      <Notice
        problem={list.problem}
        loading={!list.items}
        onRetry={() => void list.again()}
        empty={list.items?.length === 0 && 'Nobody found'}
      />
      {list.items?.map((person) => (
        <View key={person.id} style={[styles.card, s.card]}>
          <Text style={s.name}>{person.name ?? 'No name yet'}</Text>
          <Line label="Mobile Number" value={toMobileNumber(person.phone ?? '')} />
          {person.city && <Line label="City" value={person.city} />}
          {person.supplier && <Line label="Role" value="Supplier" />}
          <Line label="Account" value={person.status === 'active' ? 'Active' : 'Blocked'} />
          <Line label="Since" value={momentText(person.since)} />
          <View style={s.buttons}>
            {person.phone && (
              <SmallButton title="Call" icon="phone" color={C.teal} onPress={() => void call(person.phone!)} />
            )}
            {person.id !== me && (
              <SmallButton
                title="Message"
                icon="ion:chatbubble-ellipses"
                onPress={() => void run('Chat not opened', () => openChat('support', undefined, person.id), onChat)}
              />
            )}
            {person.id !== me && (
              <SmallButton
                title={person.status === 'active' ? 'Block' : 'Unblock'}
                color={person.status === 'active' ? C.coral : C.raised}
                onPress={() => !busy && setStatus(person)}
              />
            )}
          </View>
        </View>
      ))}
      {list.more && <Button title={list.adding ? 'Loading...' : 'Load More'} onPress={() => void more()} />}
    </>
  );
}

const statuses: { status: SupplierStatus; label: string }[] = [
  { status: 'pending', label: 'Applications' },
  { status: 'approved', label: 'Approved' },
  { status: 'suspended', label: 'Suspended' },
  { status: 'rejected', label: 'Rejected' },
];
const decisions: Record<SupplierStatus, { to: SupplierStatus; title: string; text: string }[]> = {
  pending: [
    { to: 'approved', title: 'Approve', text: 'They can add drivers and vehicles, and get bookings.' },
    { to: 'rejected', title: 'Reject', text: 'They stay a customer.' },
  ],
  approved: [{ to: 'suspended', title: 'Suspend', text: 'They get no new bookings and lose the supplier pages.' }],
  suspended: [{ to: 'approved', title: 'Approve Again', text: 'They can work as a supplier again.' }],
  rejected: [{ to: 'approved', title: 'Approve', text: 'They can add drivers and vehicles, and get bookings.' }],
};

function Suppliers({ me, onChat }: ListProps) {
  const [only, setOnly] = useState<SupplierStatus>('pending');
  const list = useLoad(() => loadSuppliers(only), only);
  const { busy, run } = useAction();
  const decide = (supplier: SupplierRecord, { to, title, text }: (typeof decisions)['pending'][number]) =>
    confirm(`${title}: ${supplier.business}?`, text, title, () =>
      void run(
        'Not changed',
        () => decideSupplier(supplier.id, supplier.status, to),
        () => void list.again(),
      ),
    );
  return (
    <>
      <View style={s.chips}>
        {statuses.map(({ status, label }) => (
          <Chip key={status} label={label} on={only === status} onPress={() => setOnly(status)} />
        ))}
      </View>
      <Notice
        problem={list.problem}
        loading={!list.data}
        onRetry={() => void list.again()}
        empty={list.data?.length === 0 && (only === 'pending' ? 'No applications are waiting' : 'Nobody here')}
      />
      {list.data?.map((supplier) => (
        <View key={supplier.id} style={[styles.card, s.card]}>
          <Text style={s.name}>{supplier.business}</Text>
          <Line label="City" value={supplier.city} />
          <Line label="Name" value={supplier.name ?? 'No name yet'} />
          <Line label="Mobile Number" value={toMobileNumber(supplier.phone ?? '')} />
          {supplier.blocked && <Line label="Account" value="Blocked" />}
          <Line label="Applied" value={momentText(supplier.since)} />
          <View style={s.buttons}>
            {supplier.phone && (
              <SmallButton title="Call" icon="phone" color={C.teal} onPress={() => void call(supplier.phone!)} />
            )}
            {supplier.id !== me && (
              <SmallButton
                title="Message"
                icon="ion:chatbubble-ellipses"
                onPress={() => void run('Chat not opened', () => openChat('support', undefined, supplier.id), onChat)}
              />
            )}
            {/* The database refuses a decision about oneself too. */}
            {supplier.id !== me &&
              decisions[supplier.status].map((one) => (
                <SmallButton
                  key={one.to}
                  title={one.title}
                  color={one.to === 'approved' ? C.raised : C.coral}
                  onPress={() => !busy && decide(supplier, one)}
                />
              ))}
          </View>
        </View>
      ))}
    </>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, marginTop: 14 },
  name: { fontFamily: F.bold, fontSize: 16.5, color: C.text },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
