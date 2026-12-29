import { useRef, useState } from 'react';
import { Alert } from 'react-native';
import { toMobileNumber } from '../auth/rules';
import { Button } from '../components/Button';
import { FormField } from '../components/FormField';
import { Header } from '../components/Header';
import { useBack } from '../components/useBack';
import type { Account } from '../types';

type Props = {
  account: Account;
  onSave: (name: string, city: string) => Promise<boolean>;
  onBack: () => void;
};

export function PersonalInformationScreen({ account, onSave, onBack }: Props) {
  const [name, setName] = useState(account.name ?? '');
  const [city, setCity] = useState(account.city ?? '');
  const [busy, setBusy] = useState(false);
  // Stops a second tap at once, before the screen is drawn again.
  const waiting = useRef(false);
  const changed = name.trim() !== (account.name ?? '') || city.trim() !== (account.city ?? '');

  const leave = () => {
    if (waiting.current) return;
    if (!changed) return onBack();
    Alert.alert('Discard changes?', 'Your changes are not saved.', [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: onBack },
    ]);
  };
  useBack(leave);

  const save = async () => {
    if (waiting.current) return;
    if (!name.trim()) {
      Alert.alert('Enter name', 'Please enter your name.');
      return;
    }
    waiting.current = true;
    setBusy(true);
    try {
      if (await onSave(name.trim(), city.trim())) onBack();
    } catch (error) {
      Alert.alert('Not saved', (error as Error).message);
    } finally {
      waiting.current = false;
      setBusy(false);
    }
  };

  return (
    <>
      <Header title="Personal Information" onBack={leave} />
      <FormField
        label="Name"
        value={name}
        onChangeText={setName}
        placeholder="Enter your name"
        autoComplete="name"
        autoCapitalize="words"
        maxLength={100}
      />
      <FormField label="Mobile Number" value={toMobileNumber(account.phone ?? '')} locked />
      <FormField
        label="City"
        value={city}
        onChangeText={setCity}
        placeholder="Enter your city"
        autoCapitalize="words"
        maxLength={100}
      />
      <Button title={busy ? 'Saving...' : 'Save'} onPress={save} />
    </>
  );
}
