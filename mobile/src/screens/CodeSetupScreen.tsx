import { useState } from 'react';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';
import { finishCodes, hasCodes, startCodes, type NewCodes } from '../auth/codes';
import { Button } from '../components/Button';
import { FormField } from '../components/FormField';
import { Header } from '../components/Header';
import { Notice } from '../components/Notice';
import { useBack } from '../components/useBack';
import { useAction } from '../data/useAction';
import { useLoad } from '../data/useLoad';
import { C, F } from '../theme/colors';
import { styles } from '../theme/styles';

// Connects an authenticator app. This gives no rights: the owner still has to add the person as an admin.
export function CodeSetupScreen({ onBack }: { onBack: () => void }) {
  useBack(onBack);
  const [code, setCode] = useState('');
  const [done, setDone] = useState(false);
  const start = useLoad<NewCodes | 'ready'>(async () => ((await hasCodes()) ? 'ready' : startCodes()));
  const { busy, run } = useAction();
  const codes = start.data;
  const ready = done || codes === 'ready';

  const finish = () => {
    if (codes === null || codes === 'ready') return;
    if (code.length !== 6) return Alert.alert('Enter code', 'Please enter the 6-digit code.');
    void run('Not connected', () => finishCodes(codes.id, code), () => setDone(true));
  };
  return (
    <>
      <Header title="Authenticator App" onBack={onBack} />
      <Notice problem={start.problem} loading={start.loading} onRetry={() => void start.again()} />
      {ready && (
        <View style={[styles.card, s.card]}>
          <Text style={s.title}>Your authenticator app is connected</Text>
          <Text style={[styles.muted, s.text]}>Please tell the owner. Only the owner can add you as an admin.</Text>
        </View>
      )}
      {codes && codes !== 'ready' && !done && (
        <>
          <View style={[styles.card, s.card]}>
            <Text style={s.title}>1. Add this account</Text>
            <Text style={[styles.muted, s.text]}>
              Install an authenticator app, for example Google Authenticator. If it is on this phone, tap the button.
              Otherwise type this key into it. Show the key to nobody.
            </Text>
            <Text style={s.secret} selectable accessibilityLabel="Key">
              {codes.secret.replace(/(.{4})(?=.)/g, '$1 ')}
            </Text>
            <Button
              title="Open Authenticator App"
              onPress={() =>
                void Linking.openURL(codes.link).catch(() =>
                  Alert.alert('No authenticator app found', 'Please install one, or type the key into it.'),
                )
              }
            />
          </View>
          <FormField
            label="2. Enter the code it shows"
            value={code}
            onChangeText={(text) => setCode(text.replace(/\D/g, '').slice(0, 6))}
            placeholder="6-digit code"
            keyboardType="number-pad"
            autoComplete="one-time-code"
          />
          <Button title={busy ? 'Checking...' : 'Connect'} onPress={finish} />
        </>
      )}
    </>
  );
}

const s = StyleSheet.create({
  card: { padding: 16, marginTop: 14 },
  title: { fontFamily: F.bold, fontSize: 16, color: C.text },
  text: { marginTop: 6, lineHeight: 21 },
  secret: { fontFamily: F.semi, fontSize: 17, color: C.text, letterSpacing: 1, marginTop: 14 },
});
