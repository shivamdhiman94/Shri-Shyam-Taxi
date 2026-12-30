import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Header } from '../components/Header';
import { useBack } from '../components/useBack';
import { confirm, useAction } from '../data/useAction';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Role } from '../types';

type Props = {
  role: Role;
  onDelete: () => Promise<void>;
  onDeleted: () => void;
  onBack: () => void;
};

// What the database does is in the migration "account_deletion". This page has to say the same.
export function DeleteAccountScreen({ role, onDelete, onDeleted, onBack }: Props) {
  const { busy, run } = useAction();
  useBack(() => !busy && onBack());

  const parts = [
    {
      title: 'What is deleted',
      text:
        'Your name, mobile number and city, your chats and pictures, your notifications and your login. ' +
        (role === 'supplier'
          ? 'Also your business name and the drivers you added, with their numbers, licences and photos.'
          : role === 'driver'
            ? 'Also your licence and photo. Your supplier sees only "Deleted driver".'
            : 'Also the addresses and notes in your bookings.'),
    },
    {
      title: 'What we keep',
      text:
        'The records of past trips and payments, without your name, number and addresses: booking number, date, ' +
        'vehicle, fare and payment.',
    },
    {
      title: 'Before you delete',
      text:
        role === 'customer'
          ? 'Open bookings must be finished or cancelled first.'
          : 'Open trips must be finished first, or given to someone else by our office.',
    },
  ];
  const ask = () =>
    confirm('Delete your account?', 'This cannot be taken back.', 'Delete', () =>
      void run('Account not deleted', onDelete, onDeleted),
    );

  return (
    <>
      <Header title="Delete Account" onBack={() => !busy && onBack()} />
      {parts.map(({ title, text }) => (
        <View key={title} style={[styles.card, s.card]}>
          <Text style={s.title}>{title}</Text>
          <Text style={[styles.muted, s.text]}>{text}</Text>
        </View>
      ))}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Delete My Account"
        style={({ pressed }) => [s.button, (pressed || busy) && { opacity: 0.6 }]}
        onPress={() => !busy && ask()}
      >
        <Text style={s.buttonText}>{busy ? 'Deleting...' : 'Delete My Account'}</Text>
      </Pressable>
      <Text style={[styles.muted, s.again]}>You can sign up again with the same number. The new account starts empty.</Text>
    </>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, marginTop: 12 },
  title: { fontFamily: F.bold, fontSize: 15.5, color: C.text },
  text: { marginTop: 5, lineHeight: 21 },
  button: {
    minHeight: 54,
    borderRadius: 27,
    marginTop: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.coral,
  },
  buttonText: { fontFamily: F.semi, fontSize: 16, color: C.ink },
  again: { textAlign: 'center', marginTop: 14 },
});
