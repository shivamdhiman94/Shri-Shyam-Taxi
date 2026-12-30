import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { loadComplaints, reportProblem } from '../api/market';
import { momentText, reasonLabel } from '../data/bookingRules';
import { useAction } from '../data/useAction';
import { useLoad } from '../data/useLoad';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Reason } from '../types';
import { Chip } from './BookingFilters';
import { Button } from './Button';
import { FormField } from './FormField';

type Props = { bookingId: string; me: string; about: 'driver' | 'customer'; onWriting: (open: boolean) => void };

// Tells the office about the other person of a trip, and shows what came of it.
export function ReportProblem({ bookingId, me, about, onWriting }: Props) {
  const [reason, setReason] = useState<Reason | null>(null);
  const [details, setDetails] = useState('');
  const [open, setOpen] = useState(false);
  const list = useLoad(() => loadComplaints(bookingId, me), bookingId);
  const { busy, run } = useAction();
  const show = (next: boolean) => {
    setOpen(next);
    onWriting(next);
  };
  const send = () => {
    if (!reason) return Alert.alert('What went wrong?', 'Please choose one.');
    if (reason === 'other' && !details.trim()) return Alert.alert('Tell us more', 'Please describe what happened.');
    void run(
      'Not sent',
      () => reportProblem(bookingId, reason, details),
      () => {
        show(false);
        setReason(null);
        setDetails('');
        void list.again(true);
        Alert.alert('Sent', 'Our office looks at it. The other person does not see who reported them.');
      },
    );
  };
  const waiting = list.data?.some(({ closed }) => !closed);
  return (
    <>
      {list.data?.map((one) => (
        <View key={one.id} style={[styles.card, s.card]}>
          <Text style={s.title}>Your complaint: {reasonLabel[one.reason]}</Text>
          <Text style={styles.muted}>{momentText(one.at)}</Text>
          <Text style={[styles.muted, { marginTop: 6, color: one.closed ? C.teal : C.gold }]}>
            {one.closed ? (one.answer ?? 'We looked at it and closed it.') : 'Our office is looking at it.'}
          </Text>
        </View>
      ))}
      {!waiting && list.data && !open && (
        <Pressable accessibilityRole="button" hitSlop={8} style={s.link} onPress={() => show(true)}>
          <Text style={[styles.link, { color: C.muted }]}>Report the {about}</Text>
        </Pressable>
      )}
      {open && (
        <View style={[styles.card, s.card]}>
          <Text style={s.title}>What went wrong?</Text>
          <View style={s.chips}>
            {(Object.keys(reasonLabel) as Reason[]).map((one) => (
              <Chip key={one} label={reasonLabel[one]} on={reason === one} onPress={() => setReason(one)} />
            ))}
          </View>
          <FormField
            inCard
            label="What happened?"
            value={details}
            onChangeText={setDetails}
            placeholder="Tell us more"
            maxLength={1000}
          />
          <Button title={busy ? 'Sending...' : 'Send to Our Office'} onPress={send} />
          <Pressable accessibilityRole="button" hitSlop={8} style={s.link} onPress={() => show(false)}>
            <Text style={[styles.link, { color: C.muted }]}>Close</Text>
          </Pressable>
        </View>
      )}
    </>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, marginTop: 14 },
  title: { fontFamily: F.semi, fontSize: 15, color: C.text },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  link: { alignSelf: 'center', marginTop: 14, padding: 8 },
});
