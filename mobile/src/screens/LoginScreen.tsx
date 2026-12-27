import { Alert, ScrollView, StatusBar, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../components/Button';
import { C } from '../theme/colors';
import { styles } from '../theme/styles';

type Props = { phone: string; setPhone: (phone: string) => void; onLogin: () => void };

// Demo login: no OTP is sent and nothing is verified yet.
export function LoginScreen({ phone, setPhone, onLogin }: Props) {
  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor={C.bg} />
      <ScrollView contentContainerStyle={styles.loginPage}>
        <View style={styles.logoCircle}>
          <Text style={styles.logoCar}>🚕</Text>
        </View>
        <Text style={styles.brand}>
          SHRI SHYAM <Text style={{ color: C.orange }}>TAXI</Text>
        </Text>
        <Text style={styles.tagline}>Taxi Booking & Travel Marketplace</Text>
        <Text style={styles.welcome}>Your Journey, Our Responsibility</Text>
        <View style={styles.loginIllustration}>
          <Text style={{ fontSize: 76 }}>🚘</Text>
          <Text style={styles.loginCaption}>Travel Safe • Travel Smart</Text>
        </View>
        <Text style={styles.fieldLabel}>Mobile Number</Text>
        <TextInput
          keyboardType="phone-pad"
          maxLength={10}
          value={phone}
          onChangeText={setPhone}
          placeholder="Enter mobile number"
          style={styles.input}
        />
        <Button
          title="Continue →"
          onPress={() => {
            if (phone.length !== 10) {
              Alert.alert('Enter valid number', 'Please enter a 10-digit mobile number.');
              return;
            }
            Alert.alert('Demo login', 'OTP authentication will be connected in Phase 2.', [
              { text: 'Continue to preview', onPress: onLogin },
            ]);
          }}
        />
        <Text style={styles.smallMuted}>By continuing, you agree to our Terms & Privacy Policy.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
