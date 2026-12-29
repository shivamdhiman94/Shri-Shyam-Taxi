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
import { CodeNeeded } from '../api/action';
import { checkOtp, logOut, sendOtp, setPassword, type OtpPurpose } from '../auth/auth';
import { enterCode } from '../auth/codes';
import {
  isGoodPassword,
  isMobileNumber,
  OTP_LENGTH,
  PASSWORD_HINT,
  RESEND_SECONDS,
  toMobileNumber,
} from '../auth/rules';

type Props = {
  purpose: OtpPurpose;
  phone: string;
  setPhone: (phone: string) => void;
  onBack: () => void;
  onLogin: () => void;
};

// Sign Up and Forgot Password are the same three steps: mobile number, OTP, new password.
export function VerifyPhoneScreen({ purpose, phone, setPhone, onBack, onLogin }: Props) {
  const window = useWindowDimensions();
  const [step, setStep] = useState<'phone' | 'otp' | 'password' | 'code'>('phone');
  const [otp, setOtp] = useState('');
  const [hadAccount, setHadAccount] = useState(purpose === 'forgotPassword');
  // From the authenticator app. Only accounts that have one are asked.
  const [code, setCode] = useState('');
  const [password, setPasswordText] = useState('');
  const [repeated, setRepeated] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);

  const wait = Math.max(0, Math.ceil((resendAt - now) / 1000));
  useEffect(() => {
    if (step !== 'otp') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [step]);

  const goBack = () => {
    if (busy) return;
    // After the OTP the person is signed in, but the login only counts once a password is set.
    if (step === 'password' || step === 'code') void logOut();
    onBack();
  };
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      goBack();
      return true;
    });
    return () => back.remove();
  });

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } catch (error) {
      Alert.alert('Please try again', (error as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const requestOtp = () => {
    if (!isMobileNumber(phone)) {
      Alert.alert('Enter valid number', 'Please enter a 10-digit mobile number.');
      return;
    }
    void run(async () => {
      await sendOtp(phone, purpose);
      setOtp('');
      setNow(Date.now());
      setResendAt(Date.now() + RESEND_SECONDS * 1000);
      setStep('otp');
    });
  };

  const verify = () => {
    if (otp.length !== OTP_LENGTH) {
      Alert.alert('Enter OTP', `Please enter the ${OTP_LENGTH}-digit OTP.`);
      return;
    }
    void run(async () => {
      const result = await checkOtp(phone, otp);
      if (result.hadAccount) setHadAccount(true);
      setStep('password');
    });
  };

  const savePassword = () => {
    if (!isGoodPassword(password)) {
      Alert.alert('Choose a stronger password', PASSWORD_HINT);
      return;
    }
    if (password !== repeated) {
      Alert.alert('Passwords do not match', 'Please type the same password twice.');
      return;
    }
    void run(async () => {
      try {
        await setPassword(password, true);
      } catch (error) {
        if (!(error instanceof CodeNeeded)) throw error;
        setCode('');
        setStep('code');
        return;
      }
      onLogin();
    });
  };

  const verifyCode = () => {
    if (code.length !== 6) {
      Alert.alert('Enter code', 'Please enter the 6-digit code.');
      return;
    }
    void run(async () => {
      await enterCode(code);
      await setPassword(password, true);
      onLogin();
    });
  };

  const width = Math.min(window.width, 600);
  const title = {
    phone: purpose === 'signUp' ? 'Create Account' : 'Forgot Password?',
    otp: 'Enter OTP',
    password: 'Set Password',
    code: 'Enter Code',
  }[step];
  const subtitle = {
    phone: 'We will send an OTP to your mobile number',
    otp:
      purpose === 'signUp'
        ? `We sent an OTP to +91 ${phone}`
        : `If +91 ${phone} has an account, we sent it an OTP`,
    password:
      purpose === 'signUp' && hadAccount
        ? 'This number already has an account. Set a new password for it.'
        : PASSWORD_HINT,
    code: 'Please enter the code from your authenticator app',
  }[step];

  return (
    <KeyboardAvoidingView style={s.page} behavior="padding">
      <StatusBar barStyle="dark-content" />
      <ScrollView
        bounces={false}
        overScrollMode="never"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentInsetAdjustmentBehavior="never"
      >
        <View style={{ width, alignSelf: 'center' }}>
          {/* The top of the login artwork, down to where its white card begins. */}
          <View style={[s.hero, { height: (776 / 853) * width }]}>
            <Image
              source={require('../../assets/login/background.png')}
              style={{ width, height: (1844 / 853) * width }}
              resizeMode="stretch"
              fadeDuration={0}
              accessible
              accessibilityLabel="Shri Shyam Taxi. Travel Safe, Travel Smart."
            />
          </View>
          <View style={s.card}>
            <Text style={s.title} accessibilityRole="header">
              {title}
            </Text>
            <Text style={s.subtitle}>{subtitle}</Text>

            {step === 'phone' && (
              <>
                <Input
                  label="Mobile Number"
                  value={phone}
                  onChangeText={(text) => setPhone(toMobileNumber(text))}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  onSubmitEditing={requestOtp}
                />
                <MainButton title="Send OTP" busy={busy} onPress={requestOtp} />
              </>
            )}

            {step === 'otp' && (
              <>
                <Input
                  label="OTP"
                  value={otp}
                  onChangeText={(text) => setOtp(text.replace(/\D/g, '').slice(0, OTP_LENGTH))}
                  keyboardType="number-pad"
                  textContentType="oneTimeCode"
                  autoComplete="sms-otp"
                  autoFocus
                  onSubmitEditing={verify}
                />
                <MainButton title="Verify" busy={busy} onPress={verify} />
                <View style={s.links}>
                  <Link title="Change number" disabled={busy} onPress={() => setStep('phone')} />
                  <Link
                    title={wait ? `Resend OTP in ${wait}s` : 'Resend OTP'}
                    disabled={busy || wait > 0}
                    onPress={requestOtp}
                  />
                </View>
              </>
            )}

            {step === 'password' && (
              <>
                <Input
                  label="New Password"
                  value={password}
                  onChangeText={setPasswordText}
                  secureTextEntry={!showPassword}
                  autoComplete="new-password"
                  maxLength={72}
                />
                <Input
                  label="Repeat Password"
                  value={repeated}
                  onChangeText={setRepeated}
                  secureTextEntry={!showPassword}
                  autoComplete="new-password"
                  maxLength={72}
                  onSubmitEditing={savePassword}
                />
                <MainButton title="Save and Login" busy={busy} onPress={savePassword} />
                <View style={s.links}>
                  <Link
                    title={showPassword ? 'Hide password' : 'Show password'}
                    onPress={() => setShowPassword(!showPassword)}
                  />
                </View>
              </>
            )}

            {step === 'code' && (
              <>
                <Input
                  label="Code"
                  value={code}
                  onChangeText={(text) => setCode(text.replace(/\D/g, '').slice(0, 6))}
                  keyboardType="number-pad"
                  autoFocus
                  onSubmitEditing={verifyCode}
                />
                <MainButton title="Save and Login" busy={busy} onPress={verifyCode} />
              </>
            )}

            <View style={s.footer}>
              <Text style={s.footerText}>Already have an account? </Text>
              <Link title="Login" orange disabled={busy} onPress={goBack} />
            </View>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Input({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <TextInput
      style={s.input}
      placeholder={label}
      accessibilityLabel={label}
      placeholderTextColor="#666B87"
      autoCapitalize="none"
      autoCorrect={false}
      {...props}
    />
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
      style={({ pressed }) => [s.button, pressed && s.pressed]}
    >
      {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={s.buttonText}>{title}</Text>}
    </Pressable>
  );
}

function Link(props: { title: string; onPress: () => void; disabled?: boolean; orange?: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={props.disabled} onPress={props.onPress} hitSlop={12}>
      <Text style={[s.link, props.orange && s.linkOrange, props.disabled && s.linkOff]}>{props.title}</Text>
    </Pressable>
  );
}

// Colours measured from the login artwork.
const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F6EBDD' },
  hero: { overflow: 'hidden' },
  card: {
    marginHorizontal: 12,
    marginBottom: 32,
    padding: 18,
    paddingTop: 20,
    borderRadius: 28,
    backgroundColor: '#FDFDFE',
    boxShadow: '0 4px 14px rgba(0, 23, 78, 0.10)',
  },
  title: { fontSize: 26, fontWeight: '800', color: '#00174E', textAlign: 'center' },
  subtitle: { fontSize: 15, color: '#666B87', textAlign: 'center', marginTop: 6, marginBottom: 20 },
  input: {
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E9E9EE',
    backgroundColor: '#F4F4F6',
    paddingHorizontal: 22,
    fontSize: 16,
    color: '#00174E',
    marginBottom: 14,
  },
  button: {
    height: 50,
    borderRadius: 25,
    backgroundColor: '#FD9801',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { backgroundColor: '#E58D00' },
  buttonText: { color: '#FFFFFF', fontSize: 18, fontWeight: '700' },
  links: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 18 },
  link: { fontSize: 14, fontWeight: '600', color: '#00237E' },
  linkOrange: { color: '#FE950D', fontWeight: '700' },
  linkOff: { color: '#8C90A3' },
  footer: { flexDirection: 'row', justifyContent: 'center', marginTop: 24 },
  footerText: { fontSize: 14, color: '#00174E' },
});
