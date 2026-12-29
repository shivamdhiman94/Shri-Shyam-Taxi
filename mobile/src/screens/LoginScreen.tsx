import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputProps,
} from 'react-native';
import { logIn, logOut, sendOtp } from '../auth/auth';
import { isMobileNumber, OTP_LENGTH, RESEND_SECONDS, toMobileNumber } from '../auth/rules';
import { Icon, type IconName } from '../components/Icon';
import { C, F } from '../theme/colors';

type Props = { phone: string; setPhone: (phone: string) => void; onLogin: () => void };

const MAX_WIDTH = 600;
// The two pieces of the login artwork, in pixels.
const TOP = { w: 853, h: 800 };
const BOTTOM = { w: 853, h: 232 };

// Logging in and making an account are the same: a mobile number, then the OTP that was sent to it.
export function LoginScreen({ phone, setPhone, onLogin }: Props) {
  const width = Math.min(useWindowDimensions().width, MAX_WIDTH);
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [otp, setOtp] = useState('');
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  // The number that got the latest OTP, and when it may get another one.
  const [sentTo, setSentTo] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now());

  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));
  useEffect(() => {
    if (step !== 'otp') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [step]);

  const run = async (title: string, work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } catch (error) {
      Alert.alert(title, (error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const requestOtp = () => {
    if (!isMobileNumber(phone)) {
      Alert.alert('Enter valid number', 'Please enter a 10-digit mobile number.');
      return;
    }
    // The person only looked at the number again: the OTP on its way still counts.
    if (step === 'phone' && phone === sentTo && Date.now() < resendAt) {
      setNow(Date.now());
      setStep('otp');
      return;
    }
    void run('OTP not sent', async () => {
      await sendOtp(phone);
      setOtp('');
      setSentTo(phone);
      setNow(Date.now());
      setResendAt(Date.now() + RESEND_SECONDS * 1000);
      setStep('otp');
    });
  };

  const verify = (code: string) => {
    if (code.length !== OTP_LENGTH) {
      Alert.alert('Enter OTP', `Please enter the ${OTP_LENGTH}-digit OTP.`);
      return;
    }
    void run('Login failed', async () => {
      await logIn(phone, code, remember);
      onLogin();
    });
  };
  const typeOtp = (text: string) => {
    const code = text.replace(/\D/g, '').slice(0, OTP_LENGTH);
    setOtp(code);
    if (code.length === OTP_LENGTH && code !== otp) verify(code);
  };

  const changeNumber = () => {
    if (busy) return;
    setOtp('');
    setStep('phone');
    // The OTP may have been right while the account could not be loaded.
    void logOut();
  };
  useEffect(() => {
    if (step !== 'otp') return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      changeNumber();
      return true;
    });
    return () => back.remove();
  });

  return (
    <KeyboardAvoidingView style={s.page} behavior="padding">
      <StatusBar barStyle="light-content" />
      <ScrollView
        bounces={false}
        overScrollMode="never"
        contentContainerStyle={s.scroll}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
      >
        <Image
          source={require('../../assets/login/night-top.png')}
          style={{ width, height: (TOP.h / TOP.w) * width }}
          resizeMode="stretch"
          fadeDuration={0}
          accessible
          accessibilityLabel="Shri Shyam Taxi. Travel Safe, Travel Smart."
        />
        <View style={[s.card, { width: width - 24 }]}>
          <Text style={s.title} accessibilityRole="header">
            {step === 'phone' ? 'Welcome Back 👋' : 'Enter OTP'}
          </Text>
          <Text style={s.subtitle}>
            {step === 'phone' ? 'Sign in to continue with Shri Shyam Taxi' : `We sent an OTP to +91 ${phone}`}
          </Text>

          {step === 'phone' ? (
            <>
              <Input
                key="phone"
                icon="account"
                label="Mobile Number"
                value={phone}
                onChangeText={(text) => setPhone(toMobileNumber(text))}
                keyboardType="phone-pad"
                autoComplete="tel"
                editable={!busy}
                onSubmitEditing={requestOtp}
              />
              <Pressable
                style={s.remember}
                accessibilityRole="checkbox"
                accessibilityLabel="Remember Me"
                accessibilityState={{ checked: remember }}
                hitSlop={8}
                onPress={() => setRemember(!remember)}
              >
                <View style={[s.box, remember && s.checked]}>
                  {remember && <Icon name="check-bold" size={14} color={C.ink} />}
                </View>
                <Text style={s.text}>Remember Me</Text>
              </Pressable>
              <MainButton title="Send OTP" busy={busy} onPress={requestOtp} />
              <Text style={s.hint}>New here? The same OTP makes your account.</Text>
            </>
          ) : (
            <>
              <Input
                key="otp"
                icon="lock"
                label={`${OTP_LENGTH}-digit OTP`}
                value={otp}
                onChangeText={typeOtp}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="sms-otp"
                autoFocus
                editable={!busy}
                onSubmitEditing={() => verify(otp)}
              />
              <MainButton title="Login" busy={busy} onPress={() => verify(otp)} />
              <View style={s.links}>
                <Link title="Change number" disabled={busy} onPress={changeNumber} />
                <Link
                  title={wait ? `Resend OTP in ${wait}s` : 'Resend OTP'}
                  disabled={busy || wait > 0}
                  onPress={requestOtp}
                />
              </View>
            </>
          )}
        </View>
        <Image
          source={require('../../assets/login/night-bottom.png')}
          style={[s.bottom, { width, height: (BOTTOM.h / BOTTOM.w) * width }]}
          resizeMode="stretch"
          fadeDuration={0}
          accessible
          accessibilityLabel="Your Trusted Travel Partner"
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Input({ icon, label, ...props }: TextInputProps & { icon: IconName; label: string }) {
  return (
    <View style={s.field}>
      <Icon name={icon} size={22} />
      <TextInput
        style={s.input}
        placeholder={label}
        accessibilityLabel={label}
        placeholderTextColor={C.muted}
        maxFontSizeMultiplier={1.3}
        autoCorrect={false}
        {...props}
      />
    </View>
  );
}

function MainButton({ title, busy, onPress }: { title: string; busy: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => [s.button, pressed && { backgroundColor: C.goldDark }]}
    >
      {busy ? (
        <ActivityIndicator color={C.ink} />
      ) : (
        <>
          <Text style={s.buttonText}>{title}</Text>
          <Icon name="ion:arrow-forward" size={21} color={C.ink} />
        </>
      )}
    </Pressable>
  );
}

function Link({ title, onPress, disabled }: { title: string; onPress: () => void; disabled: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} hitSlop={12}>
      <Text style={[s.link, disabled && { color: C.muted }]}>{title}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.bg },
  scroll: { flexGrow: 1, alignItems: 'center' },
  card: {
    marginTop: -8,
    marginBottom: 20,
    padding: 18,
    paddingTop: 22,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.surface,
  },
  title: { fontFamily: F.bold, fontSize: 25, letterSpacing: -0.7, color: C.text, textAlign: 'center' },
  subtitle: { fontFamily: F.regular, fontSize: 14, color: C.muted, textAlign: 'center', marginTop: 6, marginBottom: 20 },
  field: {
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    borderRadius: 27,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.raised,
    marginBottom: 14,
  },
  input: { flex: 1, minWidth: 0, height: '100%', padding: 0, fontFamily: F.medium, fontSize: 16, color: C.text },
  remember: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 10, marginBottom: 16, marginLeft: 2 },
  box: {
    width: 21,
    height: 21,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: C.muted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checked: { backgroundColor: C.gold, borderColor: C.gold },
  text: { fontFamily: F.medium, fontSize: 14, color: C.text },
  button: {
    height: 54,
    flexDirection: 'row',
    gap: 12,
    borderRadius: 27,
    backgroundColor: C.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: { fontFamily: F.semi, fontSize: 17, color: C.ink },
  hint: { fontFamily: F.regular, fontSize: 13.5, color: C.muted, textAlign: 'center', marginTop: 18 },
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10, marginTop: 18 },
  link: { fontFamily: F.semi, fontSize: 14, color: C.gold },
  bottom: { marginTop: 'auto' },
});
