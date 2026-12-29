import { useRef, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { Button } from '../components/Button';
import { FormField } from '../components/FormField';
import { Header } from '../components/Header';
import { Icon, type IconName } from '../components/Icon';
import { useBack } from '../components/useBack';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';
import type { Account, ApplicationStatus } from '../types';

type Props = {
  account: Account;
  onSend: (businessName: string, city: string) => Promise<boolean>;
  onBack: () => void;
};

const support = 'Please contact support: 8433062980';
const messages: Record<ApplicationStatus, { icon: IconName; title: string; text: string }> = {
  pending: {
    icon: 'clock-time-four',
    title: 'Waiting for approval',
    text: 'You can still correct your details until we approve them.',
  },
  approved: {
    icon: 'check-decagram',
    title: 'You are now a supplier',
    text: 'Your application is approved. The supplier menus are in your profile.',
  },
  rejected: { icon: 'close-circle', title: 'Application not approved', text: support },
  suspended: { icon: 'close-circle', title: 'Supplier account suspended', text: support },
};

export function SupplierApplicationScreen({ account, onSend, onBack }: Props) {
  const { application } = account;
  const saved = { name: application?.businessName ?? '', city: application?.city ?? account.city ?? '' };
  const [name, setName] = useState(saved.name);
  const [city, setCity] = useState(saved.city);
  const [busy, setBusy] = useState(false);
  // Stops a second tap at once, before the screen is drawn again.
  const waiting = useRef(false);
  const canEdit = !application || application.status === 'pending';
  const changed = canEdit && (name.trim() !== saved.name || city.trim() !== saved.city);

  const leave = () => {
    if (waiting.current) return;
    if (!changed) return onBack();
    Alert.alert('Discard changes?', 'Your changes are not sent.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: onBack },
    ]);
  };
  useBack(leave);

  const send = async () => {
    if (waiting.current) return;
    if (name.trim().length < 2) {
      Alert.alert('Enter business name', 'Please enter the name of your business.');
      return;
    }
    if (!city.trim()) {
      Alert.alert('Enter city', 'Please enter the city of your business.');
      return;
    }
    waiting.current = true;
    setBusy(true);
    try {
      if (await onSend(name.trim(), city.trim())) {
        Alert.alert(application ? 'Changes saved' : 'Application sent', 'We will check your details.');
      }
    } catch (error) {
      Alert.alert('Not sent', (error as Error).message);
    } finally {
      waiting.current = false;
      setBusy(false);
    }
  };

  const message = application && messages[application.status];
  return (
    <>
      <Header title="Become a Supplier" onBack={leave} />
      {message && (
        <View style={[styles.card, s.status]}>
          <Icon name={message.icon} size={34} />
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{message.title}</Text>
            <Text style={[styles.muted, { marginTop: 4 }]}>{message.text}</Text>
          </View>
        </View>
      )}
      {canEdit && (
        <>
          <FormField
            label="Business Name"
            value={name}
            onChangeText={setName}
            placeholder="Enter your business name"
            autoCapitalize="words"
            maxLength={120}
          />
          <FormField
            label="City"
            value={city}
            onChangeText={setCity}
            placeholder="Enter the city of your business"
            autoCapitalize="words"
            maxLength={100}
          />
          <Button
            title={busy ? 'Sending...' : application ? 'Save Changes' : 'Send Application'}
            onPress={send}
          />
        </>
      )}
    </>
  );
}

const s = StyleSheet.create({
  status: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, marginTop: 10 },
  title: { fontFamily: F.bold, fontSize: 16.5, color: C.text },
});
