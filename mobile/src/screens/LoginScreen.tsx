import { useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import { logIn } from '../auth/auth';
import { toMobileNumber } from '../auth/rules';

type Props = {
  phone: string;
  setPhone: (phone: string) => void;
  onLogin: () => void;
  onSignUp: () => void;
  onForgotPassword: () => void;
};
type Box = { x: number; y: number; w: number; h: number };

// The approved design is used as the artwork itself, so every position below is
// in pixels of that 853 x 1844 design and is scaled to the phone's width.
const DESIGN = { w: 853, h: 1844 };
const MAX_WIDTH = 600;
const NAVY = '#00174E';

const art = {
  background: require('../../assets/login/background.png'),
  mobile: require('../../assets/login/placeholder-mobile.png'),
  password: require('../../assets/login/placeholder-password.png'),
  eye: require('../../assets/login/eye.png'),
  eyeOff: require('../../assets/login/eye-off.png'),
};

const box = {
  mobileHint: { x: 172, y: 980, w: 232, h: 60 },
  mobileInput: { x: 176, y: 966, w: 590, h: 88 },
  passwordHint: { x: 172, y: 1100, w: 152, h: 60 },
  passwordInput: { x: 176, y: 1084, w: 536, h: 88 },
  eyeIcon: { x: 722, y: 1102, w: 56, h: 54 },
  eyeButton: { x: 714, y: 1084, w: 80, h: 88 },
  checkbox: { x: 61, y: 1198, w: 42, h: 42 },
  remember: { x: 54, y: 1180, w: 260, h: 78 },
  forgot: { x: 560, y: 1180, w: 240, h: 78 },
  loginBusy: { x: 690, y: 1268, w: 90, h: 97 },
  login: { x: 60, y: 1268, w: 734, h: 97 },
  google: { x: 60, y: 1436, w: 350, h: 79 },
  apple: { x: 443, y: 1436, w: 351, h: 79 },
  signUp: { x: 520, y: 1526, w: 140, h: 70 },
} satisfies Record<string, Box>;

const comingSoon = (feature: string) =>
  Alert.alert(feature, 'This is not available yet. Please use your mobile number and password.');

export function LoginScreen({ phone, setPhone, onLogin, onSignUp, onForgotPassword }: Props) {
  const window = useWindowDimensions();
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<TextInput>(null);

  const width = Math.min(window.width, MAX_WIDTH);
  const scale = width / DESIGN.w;
  const place = ({ x, y, w, h }: Box) => ({
    position: 'absolute' as const,
    left: x * scale,
    top: y * scale,
    width: w * scale,
    height: h * scale,
  });
  const inputText = { fontSize: 32 * scale };

  const login = async () => {
    if (busy) return;
    if (!/^\d{10}$/.test(phone)) {
      Alert.alert('Enter valid number', 'Please enter a 10-digit mobile number.');
      return;
    }
    if (!password) {
      Alert.alert('Enter password', 'Please enter your password.');
      return;
    }
    setBusy(true);
    try {
      await logIn(phone, password, remember);
      onLogin();
    } catch (error) {
      Alert.alert('Login failed', (error as Error).message);
    } finally {
      setBusy(false);
    }
  };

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
        <View style={{ width, height: DESIGN.h * scale, alignSelf: 'center' }}>
          <Image
            source={art.background}
            style={{ width, height: DESIGN.h * scale }}
            resizeMode="stretch"
            fadeDuration={0}
            accessible
            accessibilityLabel="Shri Shyam Taxi. Travel Safe, Travel Smart. Welcome Back. Sign in to continue."
          />

          {!phone && <Hint source={art.mobile} style={place(box.mobileHint)} />}
          <TextInput
            style={[s.input, inputText, place(box.mobileInput)]}
            accessibilityLabel="Mobile Number"
            value={phone}
            onChangeText={(text) => setPhone(toMobileNumber(text))}
            keyboardType="phone-pad"
            maxFontSizeMultiplier={1.3}
            autoComplete="tel"
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
          />

          {!password && <Hint source={art.password} style={place(box.passwordHint)} />}
          <TextInput
            ref={passwordRef}
            style={[s.input, inputText, place(box.passwordInput)]}
            accessibilityLabel="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
            maxFontSizeMultiplier={1.3}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            returnKeyType="go"
            onSubmitEditing={login}
          />
          <Hint source={showPassword ? art.eye : art.eyeOff} style={place(box.eyeIcon)} />
          <Pressable
            style={place(box.eyeButton)}
            accessibilityRole="button"
            accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
            onPress={() => setShowPassword(!showPassword)}
          />

          {!remember && (
            <View style={[s.unchecked, place(box.checkbox), { borderRadius: 9 * scale }]} />
          )}
          <Pressable
            style={place(box.remember)}
            accessibilityRole="checkbox"
            accessibilityLabel="Remember Me"
            accessibilityState={{ checked: remember }}
            onPress={() => setRemember(!remember)}
          />

          <Tap label="Forgot Password?" style={place(box.forgot)} onPress={onForgotPassword} />
          <Tap label="Login" style={place(box.login)} onPress={login} />
          {busy && <ActivityIndicator color="#FFFFFF" style={[place(box.loginBusy), s.noTouch]} />}
          <Tap label="Continue with Google" style={place(box.google)} onPress={() => comingSoon('Continue with Google')} />
          <Tap label="Continue with Apple" style={place(box.apple)} onPress={() => comingSoon('Continue with Apple')} />
          <Tap label="Sign Up" style={place(box.signUp)} onPress={onSignUp} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

type Placed = { style: ViewStyle };

// Pieces of the design that change while the screen is in use.
function Hint({ source, style }: Placed & { source: number }) {
  return (
    <View style={[style, s.noTouch]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={source} style={s.fill} resizeMode="stretch" fadeDuration={0} />
    </View>
  );
}

// Touch area over a button or link that is drawn in the artwork.
function Tap({ label, style, onPress }: Placed & { label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [style, s.tap, pressed && s.pressed]}
    />
  );
}

const s = StyleSheet.create({
  // Same navy as the bottom of the artwork, for phones taller than the design.
  page: { flex: 1, backgroundColor: '#041B4D' },
  input: { padding: 0, color: NAVY, backgroundColor: 'transparent' },
  unchecked: { backgroundColor: '#FFFFFF', borderWidth: 2, borderColor: NAVY },
  fill: { width: '100%', height: '100%' },
  noTouch: { pointerEvents: 'none' },
  tap: { borderRadius: 999 },
  pressed: { backgroundColor: 'rgba(0, 23, 78, 0.10)' },
});
