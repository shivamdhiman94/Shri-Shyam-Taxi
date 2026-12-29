import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { useFonts } from 'expo-font';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import {
  BLOCKED,
  currentAccount,
  logOut,
  onLoggedOut,
  restoreLogin,
  type OtpPurpose,
} from './src/auth/auth';
import { BottomNav } from './src/components/BottomNav';
import { Button } from './src/components/Button';
import { useBack } from './src/components/useBack';
import { demoAdmin } from './src/data/demoAdmin';
import { marketBookings, myBookings } from './src/data/demoBookings';
import { demoChats } from './src/data/demoChats';
import { AboutScreen } from './src/screens/AboutScreen';
import { AdminScreen } from './src/screens/AdminScreen';
import { ChatScreen } from './src/screens/ChatScreen';
import { CreateBookingScreen } from './src/screens/CreateBookingScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { MarketScreen } from './src/screens/MarketScreen';
import { MyBookingsScreen } from './src/screens/MyBookingsScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { VerifyPhoneScreen } from './src/screens/VerifyPhoneScreen';
import { C } from './src/theme/colors';
import { styles } from './src/theme/styles';
import type { Account, BookingTab, ChatTab, Tab, TripType } from './src/types';

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

type Screen = 'loading' | 'offline' | 'login' | OtpPurpose | 'home';

function Main() {
  const [screen, setScreen] = useState<Screen>('loading');
  const [account, setAccount] = useState<Account | null>(null);
  const [phone, setPhone] = useState('');
  // If the font cannot be loaded, the app still opens with the phone's own font.
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  const enter = () => {
    setAccount(currentAccount());
    setScreen('home');
  };
  const restore = () => {
    setScreen('loading');
    restoreLogin().then(
      (result) => {
        if (result === 'signedIn') return enter();
        setScreen(result === 'offline' ? 'offline' : 'login');
        if (result === 'blocked') Alert.alert('Login failed', BLOCKED);
      },
      () => setScreen('login'),
    );
  };
  useEffect(restore, []);
  useEffect(() => onLoggedOut(() => setScreen((now) => (now === 'home' ? 'login' : now))), []);

  if (screen === 'home' && account && (fontsLoaded || fontError)) {
    return (
      <Home
        account={account}
        onLogout={() => {
          setPhone('');
          setAccount(null);
          setScreen('login');
          void logOut();
        }}
      />
    );
  }
  if (screen === 'signUp' || screen === 'forgotPassword') {
    return (
      <VerifyPhoneScreen
        purpose={screen}
        phone={phone}
        setPhone={setPhone}
        onBack={() => setScreen('login')}
        onLogin={enter}
      />
    );
  }
  if (screen === 'login') {
    return (
      <LoginScreen
        phone={phone}
        setPhone={setPhone}
        onLogin={enter}
        onSignUp={() => setScreen('signUp')}
        onForgotPassword={() => setScreen('forgotPassword')}
      />
    );
  }
  return (
    <SafeAreaView style={[styles.safe, { justifyContent: 'center', padding: 24 }]}>
      {screen !== 'offline' ? (
        <ActivityIndicator size="large" color={C.orange} />
      ) : (
        <>
          <Text style={[styles.sectionTitle, { textAlign: 'center' }]}>No internet connection</Text>
          <Button title="Try again" onPress={restore} />
        </>
      )}
    </SafeAreaView>
  );
}

// Screen state lives here so it is kept when the user switches tabs, and is gone after a logout.
function Home({ account, onLogout }: { account: Account; onLogout: () => void }) {
  const [tab, setTab] = useState<Tab>('Market');
  const [page, setPage] = useState<'About' | 'Admin' | null>(null);
  const [trip, setTrip] = useState<TripType>('One Way');
  const [vehicle, setVehicle] = useState('');
  const [pickup, setPickup] = useState('');
  const [drop, setDrop] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [bookingTab, setBookingTab] = useState<BookingTab>('Booking Posted');
  const [chatTab, setChatTab] = useState<ChatTab>('Posted');
  const [sent, setSent] = useState<Record<string, string[]>>({});
  const [search, setSearch] = useState('');

  if (page === 'Admin') {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: C.white }]}>
        <StatusBar barStyle="dark-content" />
        <AdminScreen data={demoAdmin} onBack={() => setPage(null)} onLogout={onLogout} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="dark-content" />
      {/* The peach glow at the top of every screen. */}
      <View style={glow.top} />
      <KeyboardAvoidingView style={styles.app} behavior="padding">
        <ScrollView
          key={page ?? tab}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {page === 'About' ? (
            <AboutScreen onBack={() => setPage(null)} />
          ) : (
            <>
              {tab !== 'Market' && <BackToMarket onBack={() => setTab('Market')} />}
              {tab === 'Market' && (
                <MarketScreen bookings={marketBookings} search={search} setSearch={setSearch} />
              )}
              {tab === 'My Bookings' && (
                <MyBookingsScreen
                  bookings={myBookings}
                  bookingTab={bookingTab}
                  setBookingTab={setBookingTab}
                  onOpenChat={() => setTab('Chat')}
                />
              )}
              {tab === 'Post' && (
                <CreateBookingScreen
                  {...{
                    trip,
                    setTrip,
                    vehicle,
                    setVehicle,
                    pickup,
                    setPickup,
                    drop,
                    setDrop,
                    date,
                    setDate,
                    time,
                    setTime,
                  }}
                  onBack={() => setTab('Market')}
                />
              )}
              {tab === 'Chat' && (
                <ChatScreen
                  chats={demoChats}
                  chatTab={chatTab}
                  setChatTab={setChatTab}
                  sent={sent}
                  onSend={(id, text) => setSent({ ...sent, [id]: [...(sent[id] ?? []), text] })}
                />
              )}
              {tab === 'Profile' && (
                <ProfileScreen
                  isAdmin={account.role === 'admin'}
                  onAbout={() => setPage('About')}
                  onAdmin={() => setPage('Admin')}
                  onLogout={onLogout}
                />
              )}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      {page === null && <BottomNav tab={tab} onChange={setTab} />}
    </SafeAreaView>
  );
}

// Android's back button returns to the first tab before it closes the app.
function BackToMarket({ onBack }: { onBack: () => void }) {
  useBack(onBack);
  return null;
}

const glow = StyleSheet.create({
  top: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 260,
    experimental_backgroundImage: 'linear-gradient(#FDF1E6, #FBF5F1)',
  },
});
