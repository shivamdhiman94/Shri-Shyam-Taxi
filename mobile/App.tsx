import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StatusBar, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { logOut, onLoggedOut, restoreLogin, type OtpPurpose } from './src/auth/auth';
import { BottomNav } from './src/components/BottomNav';
import { Button } from './src/components/Button';
import { sampleBookings } from './src/data/demoBookings';
import { ChatScreen } from './src/screens/ChatScreen';
import { CreateBookingScreen } from './src/screens/CreateBookingScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { MarketScreen } from './src/screens/MarketScreen';
import { MyBookingsScreen } from './src/screens/MyBookingsScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { VerifyPhoneScreen } from './src/screens/VerifyPhoneScreen';
import { C } from './src/theme/colors';
import { styles } from './src/theme/styles';
import type { BookingTab, Tab, TripType } from './src/types';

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
  const [phone, setPhone] = useState('');

  const restore = () => {
    setScreen('loading');
    restoreLogin().then(
      (result) => setScreen(result === 'signedIn' ? 'home' : result === 'offline' ? 'offline' : 'login'),
      () => setScreen('login'),
    );
  };
  useEffect(restore, []);
  useEffect(() => onLoggedOut(() => setScreen((now) => (now === 'home' ? 'login' : now))), []);

  if (screen === 'home') {
    return (
      <Home
        onLogout={() => {
          setPhone('');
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
        onLogin={() => setScreen('home')}
      />
    );
  }
  if (screen === 'login') {
    return (
      <LoginScreen
        phone={phone}
        setPhone={setPhone}
        onLogin={() => setScreen('home')}
        onSignUp={() => setScreen('signUp')}
        onForgotPassword={() => setScreen('forgotPassword')}
      />
    );
  }
  return (
    <SafeAreaView style={[styles.safe, { justifyContent: 'center', padding: 24 }]}>
      {screen === 'loading' ? (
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
function Home({ onLogout }: { onLogout: () => void }) {
  const [tab, setTab] = useState<Tab>('Market');
  const [trip, setTrip] = useState<TripType>('One Way');
  const [vehicle, setVehicle] = useState('Ertiga');
  const [pickup, setPickup] = useState('');
  const [drop, setDrop] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [bookingTab, setBookingTab] = useState<BookingTab>('Booking Posted');
  const [chatText, setChatText] = useState('');
  const [messages, setMessages] = useState([
    'Welcome to Shri Shyam Taxi support. This is a demo conversation.',
  ]);
  const [search, setSearch] = useState('');

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor={C.bg} />
      <View style={styles.app}>
        <ScrollView contentContainerStyle={styles.content}>
          {tab === 'Market' && (
            <MarketScreen bookings={sampleBookings} search={search} setSearch={setSearch} />
          )}
          {tab === 'My Bookings' && (
            <MyBookingsScreen
              bookings={sampleBookings}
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
            />
          )}
          {tab === 'Chat' && (
            <ChatScreen
              chatText={chatText}
              setChatText={setChatText}
              messages={messages}
              setMessages={setMessages}
            />
          )}
          {tab === 'Profile' && <ProfileScreen onLogout={onLogout} />}
        </ScrollView>
        <BottomNav tab={tab} onChange={setTab} />
      </View>
    </SafeAreaView>
  );
}
