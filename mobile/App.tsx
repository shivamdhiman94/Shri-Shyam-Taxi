import React, { useState } from 'react';
import { ScrollView, StatusBar, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { BottomNav } from './src/components/BottomNav';
import { sampleBookings } from './src/data/demoBookings';
import { ChatScreen } from './src/screens/ChatScreen';
import { CreateBookingScreen } from './src/screens/CreateBookingScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { MarketScreen } from './src/screens/MarketScreen';
import { MyBookingsScreen } from './src/screens/MyBookingsScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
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

// Screen state lives here so it is kept when the user switches tabs.
function Main() {
  const [loggedIn, setLoggedIn] = useState(false);
  const [phone, setPhone] = useState('');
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

  if (!loggedIn) return <LoginScreen phone={phone} setPhone={setPhone} onLogin={() => setLoggedIn(true)} />;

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
          {tab === 'Profile' && <ProfileScreen onLogout={() => setLoggedIn(false)} />}
        </ScrollView>
        <BottomNav tab={tab} onChange={setTab} />
      </View>
    </SafeAreaView>
  );
}
