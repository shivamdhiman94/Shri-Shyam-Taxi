import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { decideComplaint, loadAdminComplaints } from '../../api/admin';
import { openChat } from '../../api/chat';
import { toMobileNumber } from '../../auth/rules';
import { Button } from '../../components/Button';
import { FormField } from '../../components/FormField';
import { Header } from '../../components/Header';
import { Line } from '../../components/Line';
import { Notice } from '../../components/Notice';
import { call } from '../../components/ReceivedTrip';
import { Segment } from '../../components/Segment';
import { SmallButton } from '../../components/SmallButton';
import { useBack } from '../../components/useBack';
import { momentText, reasonLabel } from '../../data/bookingRules';
import { confirm, useAction } from '../../data/useAction';
import { usePages } from '../../data/useLoad';
import { C, F } from '../../theme/colors';
import { styles } from '../../theme/styles';
import type { AdminComplaint, Outcome } from '../../types';

const tabs = ['Open', 'Closed'] as const;
const outcomes: { outcome: Outcome; title: string; text: string }[] = [
  { outcome: 'none', title: 'Close', text: 'Nothing happens to the other person.' },
  { outcome: 'warned', title: 'Warn', text: 'The other person gets a warning message.' },
  { outcome: 'blocked', title: 'Block', text: 'The other person can no longer use the app.' },
];
const outcomeText: Record<Outcome, string> = { none: 'Closed', warned: 'Warned', blocked: 'Blocked' };

type Props = {
  onOpen: (bookingId: string) => void;
  onChat: (chatId: string) => void;
  onBack: () => void;
};

// What customers and drivers wrote about each other, and what the office does about it.
export function AdminComplaints({ onOpen, onChat, onBack }: Props) {
  useBack(onBack);
  const [tab, setTab] = useState<(typeof tabs)[number]>('Open');
  const list = usePages((last?: AdminComplaint) => loadAdminComplaints(tab === 'Open', last?.at), tab);
  const more = async () => {
    const problem = await list.loadMore();
    if (problem) Alert.alert('Could not load more', problem);
  };
  return (
    <>
      <Header title="Complaints" onBack={onBack} />
      <Segment options={tabs} value={tab} onChange={setTab} />
      <Notice
        problem={list.problem}
        loading={!list.items}
        onRetry={() => void list.again()}
        empty={list.items?.length === 0 && (tab === 'Open' ? 'No open complaint' : 'Nothing yet')}
      />
      {list.items?.map((one) => (
        <ComplaintCard
          key={one.id}
          complaint={one}
          onOpen={() => onOpen(one.bookingId)}
          onChat={onChat}
          onDone={() => void list.again()}
        />
      ))}
      {list.more && <Button title={list.adding ? 'Loading...' : 'Load More'} onPress={() => void more()} />}
    </>
  );
}

type CardProps = {
  complaint: AdminComplaint;
  onOpen: () => void;
  onChat: (chatId: string) => void;
  onDone: () => void;
};
function ComplaintCard({ complaint: one, onOpen, onChat, onDone }: CardProps) {
  const [answer, setAnswer] = useState('');
  const { busy, run } = useAction();
  const by = one.byCustomer ? 'Customer' : 'Driver';
  const about = one.byCustomer ? 'driver' : 'customer';
  const decide = ({ outcome, title, text }: (typeof outcomes)[number]) =>
    confirm(`${title}: ${one.against ?? `this ${about}`}?`, text, title, () =>
      void run('Not changed', () => decideComplaint(one.id, outcome, answer.trim()), onDone),
    );
  return (
    <View style={[styles.card, s.card]}>
      <Text style={s.title}>{reasonLabel[one.reason]}</Text>
      <Text style={styles.muted}>
        Booking {one.booking}, {momentText(one.at)}
      </Text>
      {one.details && <Text style={s.details}>{one.details}</Text>}
      <Person
        label={`${by} who wrote this`}
        id={one.reporterId}
        name={one.reporter}
        phone={one.reporterPhone}
        onChat={onChat}
      />
      <Person label={`About this ${about}`} id={one.againstId} name={one.against} phone={one.againstPhone} onChat={onChat} />
      <Line label="Complaints about them" value={String(one.complaints)} />
      <Line label="Warnings so far" value={String(one.warnings)} />
      {one.againstBlocked && <Line label="Account" value="Blocked" />}
      <View style={s.buttons}>
        <SmallButton title="Open Booking" color={C.raised} onPress={onOpen} />
      </View>
      {one.closed ? (
        <>
          <Line label="Result" value={outcomeText[one.outcome ?? 'none']} />
          {one.answer && <Line label="Answer" value={one.answer} />}
        </>
      ) : (
        <>
          <FormField
            inCard
            label="Answer (optional)"
            value={answer}
            onChangeText={setAnswer}
            placeholder={`The ${by.toLowerCase()} who wrote this can read it`}
            maxLength={500}
          />
          <View style={s.buttons}>
            {outcomes
              .filter(({ outcome }) => outcome !== 'blocked' || !one.againstBlocked)
              .map((choice) => (
                <SmallButton
                  key={choice.outcome}
                  title={choice.title}
                  color={choice.outcome === 'blocked' ? C.coral : choice.outcome === 'none' ? C.teal : undefined}
                  onPress={() => !busy && decide(choice)}
                />
              ))}
          </View>
        </>
      )}
    </View>
  );
}

type PersonProps = {
  label: string;
  id: string;
  name: string | null;
  phone: string | null;
  onChat: (chatId: string) => void;
};
function Person({ label, id, name, phone, onChat }: PersonProps) {
  const { run } = useAction();
  return (
    <View style={s.person}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={s.name}>{[name ?? (phone ? 'No name' : 'Deleted account'), phone && toMobileNumber(phone)].filter(Boolean).join(', ')}</Text>
      {phone && (
        <View style={[s.buttons, { marginTop: 8 }]}>
          <SmallButton title="Call" icon="phone" color={C.teal} onPress={() => void call(phone)} />
          <SmallButton
            title="Message"
            icon="ion:chatbubble-ellipses"
            onPress={() => void run('Chat not opened', () => openChat('support', undefined, id), onChat)}
          />
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, marginTop: 14 },
  title: { fontFamily: F.bold, fontSize: 16.5, color: C.text },
  details: { fontFamily: F.regular, fontSize: 15, lineHeight: 22, color: C.text, marginTop: 10 },
  person: { marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: C.line },
  name: { fontFamily: F.semi, fontSize: 15, color: C.text, marginTop: 2 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
});
