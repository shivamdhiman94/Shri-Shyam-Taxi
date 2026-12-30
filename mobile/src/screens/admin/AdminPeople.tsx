import { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { loadPeople, setPersonStatus } from '../../api/admin';
import { openChat } from '../../api/chat';
import { toMobileNumber } from '../../auth/rules';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { Header } from '../../components/Header';
import { Line } from '../../components/Line';
import { Notice } from '../../components/Notice';
import { call } from '../../components/ReceivedTrip';
import { SmallButton } from '../../components/SmallButton';
import { useBack } from '../../components/useBack';
import { momentText } from '../../data/bookingRules';
import { confirm, useAction } from '../../data/useAction';
import { usePages } from '../../data/useLoad';
import { C, F } from '../../theme/colors';
import { styles } from '../../theme/styles';
import type { Person } from '../../types';

type Props = { me: string; onChat: (chatId: string) => void; onBack: () => void };

// Everyone with an account. Blocking ends their access at once.
export function AdminPeople({ me, onChat, onBack }: Props) {
  useBack(onBack);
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
      <Header title="Users" onBack={onBack} />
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
          {person.driver && <Line label="Role" value="Driver" />}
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

const s = StyleSheet.create({
  card: { padding: 16, marginTop: 14 },
  name: { fontFamily: F.bold, fontSize: 16.5, color: C.text },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
});
