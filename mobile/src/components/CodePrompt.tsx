import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { enterCode } from '../auth/codes';
import { useAction } from '../data/useAction';
import { C } from '../theme/colors';
import { styles } from '../theme/styles';
import { Button } from './Button';
import { FormField } from './FormField';

// Asks for the 6-digit code of the authenticator app.
export function CodeForm({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState('');
  const { busy, run } = useAction();
  const check = () => {
    if (code.length !== 6) return Alert.alert('Enter code', 'Please enter the 6-digit code.');
    void run(
      'Code not accepted',
      async () => {
        try {
          await enterCode(code);
        } finally {
          setCode('');
        }
      },
      onDone,
    );
  };
  return (
    <>
      <FormField
        label="Code from your authenticator app"
        value={code}
        onChangeText={(text) => setCode(text.replace(/\D/g, '').slice(0, 6))}
        placeholder="6-digit code"
        keyboardType="number-pad"
        autoComplete="one-time-code"
        autoFocus
        onSubmitEditing={check}
      />
      <Button title={busy ? 'Checking...' : 'Continue'} onPress={check} />
    </>
  );
}

// The same in a sheet, before one important change.
export function CodeSheet({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <Pressable accessibilityLabel="Close" style={s.outside} onPress={onClose} />
        <View style={s.sheet}>
          <Text style={styles.sectionTitle}>Confirm it is you</Text>
          <Text style={[styles.muted, { marginTop: 6 }]}>This change needs a new code.</Text>
          <CodeForm onDone={onDone} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  outside: { flex: 1, minHeight: 60, backgroundColor: C.shade },
  sheet: { backgroundColor: C.surface, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 34 },
});
