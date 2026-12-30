import { Sora_400Regular } from '@expo-google-fonts/sora/400Regular';
import { Sora_500Medium } from '@expo-google-fonts/sora/500Medium';
import { Sora_600SemiBold } from '@expo-google-fonts/sora/600SemiBold';
import { Sora_700Bold } from '@expo-google-fonts/sora/700Bold';
import { useFonts } from 'expo-font';
import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  ScrollView,
  StatusBar,
  Text,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { saveApplication, savePersonalInformation } from './src/api/account';
import { action, Refused } from './src/api/action';
import { postBooking } from './src/api/bookings';
import { openBookingChat, openChat } from './src/api/chat';
import { forgetPictures } from './src/api/files';
import { onChange } from './src/api/live';
import { countUnread, loadNotice, markNoticeRead } from './src/api/notifications';
import { NO_CONNECTION } from './src/api/supabase';
import { loadMyDashboard } from './src/api/trips';
import {
  BLOCKED,
  currentAccount,
  logOut,
  onLoggedOut,
  restoreLogin,
  type Restored,
} from './src/auth/auth';
import { BottomNav, NAV_SPACE } from './src/components/BottomNav';
import { Button } from './src/components/Button';
import { DriverCard, InviteCards } from './src/components/HomeCards';
import { Notice as ListNotice } from './src/components/Notice';
import { useBack } from './src/components/useBack';
import { emptyForm, fromIndianTime, momentText, noFilter, rupees } from './src/data/bookingRules';
import { onTap, startPush } from './src/data/push';
import { stopSharing } from './src/data/sharing';
import { useAction } from './src/data/useAction';
import { useBookings, type BookingList } from './src/data/useBookings';
import { useEvery, useLoad } from './src/data/useLoad';
import { vehicleName } from './src/data/vehicles';
import { AboutScreen } from './src/screens/AboutScreen';
import { AdminScreen } from './src/screens/AdminScreen';
import { BookingDetailsScreen } from './src/screens/BookingDetailsScreen';
import { ChatScreen } from './src/screens/ChatScreen';
import { CodeSetupScreen } from './src/screens/CodeSetupScreen';
import { ConversationScreen } from './src/screens/ConversationScreen';
import { CreateBookingScreen } from './src/screens/CreateBookingScreen';
import { DeleteAccountScreen } from './src/screens/DeleteAccountScreen';
import { DriversScreen } from './src/screens/DriversScreen';
import { InfoScreen, type InfoPage } from './src/screens/InfoScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { MarketScreen, type Stat } from './src/screens/MarketScreen';
import { EarningsScreen, TransactionsScreen } from './src/screens/MoneyScreens';
import { MyBookingsScreen } from './src/screens/MyBookingsScreen';
import { NotificationsScreen } from './src/screens/NotificationsScreen';
import { PersonalInformationScreen } from './src/screens/PersonalInformationScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { SupplierApplicationScreen } from './src/screens/SupplierApplicationScreen';
import { VehiclesScreen } from './src/screens/VehiclesScreen';
import { C } from './src/theme/colors';
import { styles } from './src/theme/styles';
import type {
  Account,
  Booking,
  BookingFilter,
  BookingForm,
  BookingTab,
  ChatTab,
  Dashboard,
  Notice,
  Role,
  Tab,
} from './src/types';

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

type Screen = 'loading' | 'offline' | 'login' | 'home';

function Main() {
  const [screen, setScreen] = useState<Screen>('loading');
  const [account, setAccount] = useState<Account | null>(null);
  const [phone, setPhone] = useState('');
  // If the font cannot be loaded, the app still opens with the phone's own font.
  const [fontsLoaded, fontError] = useFonts({
    Sora_400Regular,
    Sora_500Medium,
    Sora_600SemiBold,
    Sora_700Bold,
  });

  const enter = () => {
    setAccount(currentAccount());
    setScreen('home');
  };
  const refuse = (result: Restored) => {
    setScreen('login');
    if (result === 'blocked') Alert.alert('Login failed', BLOCKED);
  };
  const restore = () => {
    setScreen('loading');
    restoreLogin().then(
      (result) => {
        if (result === 'signedIn') enter();
        else if (result === 'offline') setScreen('offline');
        else refuse(result);
      },
      () => setScreen('login'),
    );
  };
  // Asks the server again while the app is open. Someone who logs out meanwhile stays logged out.
  const refresh = async (): Promise<Restored> => {
    const result = await restoreLogin();
    if (result === 'signedIn') setAccount((now) => now && currentAccount());
    else if (result !== 'offline') refuse(result);
    return result;
  };
  useEffect(restore, []);
  useEffect(() => onLoggedOut(() => setScreen((now) => (now === 'home' ? 'login' : now))), []);

  if (screen === 'home' && account && (fontsLoaded || fontError)) {
    return (
      <Home
        account={account}
        refresh={refresh}
        onLogout={() => {
          setPhone('');
          setAccount(null);
          setScreen('login');
          void logOut();
        }}
      />
    );
  }
  if (screen === 'login' && (fontsLoaded || fontError)) {
    return <LoginScreen phone={phone} setPhone={setPhone} onLogin={enter} />;
  }
  return (
    <SafeAreaView style={[styles.safe, { justifyContent: 'center', padding: 24 }]}>
      <StatusBar barStyle="light-content" />
      {screen !== 'offline' ? (
        <ActivityIndicator size="large" color={C.gold} />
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
// The first screen shows the nearest trip of these.
const RECENT = 20;
// A page on top of the tabs. They lie on top of each other, so "back" returns to the one before.
type Page =
  | { name: 'About' | 'Personal' | 'Supplier' | 'Notifications' | InfoPage }
  | { name: 'Drivers' | 'Vehicles' | 'Transactions' | 'Earnings' | 'Codes' | 'Delete Account' }
  | { name: 'Details' | 'Chat'; id: string }
  | { name: 'Admin'; first?: { name: 'Booking' | 'Chat'; id: string } };

// The three numbers at the top of the first screen.
function statsOf(role: Role, data: Dashboard | null): Stat[] {
  const count = (value: number | null | undefined) => (value === null || value === undefined ? '–' : String(value));
  if (role === 'supplier') {
    return [
      { icon: 'car', value: count(data?.active), label: 'Active Bookings' },
      { icon: 'currency-inr', value: data ? rupees(data.month_fares ?? 0) : '–', label: 'Fares This Month' },
      { icon: 'car', value: count(data?.vehicles), label: 'Vehicles' },
    ];
  }
  if (role === 'driver') {
    return [
      { icon: 'car', value: count(data?.active), label: 'Active Trips' },
      { icon: 'calendar-month', value: count(data?.month_completed), label: 'This Month' },
      { icon: 'check-circle', value: count(data?.completed), label: 'Completed' },
    ];
  }
  return [
    role === 'admin'
      ? { icon: 'clock-time-four', value: count(data?.pending), label: 'Pending' }
      : { icon: 'clipboard-text', value: count(data?.total), label: 'All Bookings' },
    { icon: 'car', value: count(data?.active), label: 'Active Bookings' },
    { icon: 'check-circle', value: count(data?.completed), label: 'Completed' },
  ];
}

type HomeProps = { account: Account; refresh: () => Promise<Restored>; onLogout: () => void };

function Home({ account, refresh, onLogout }: HomeProps) {
  const [tab, setTab] = useState<Tab>('Market');
  const [pages, setPages] = useState<Page[]>([]);
  const page = pages.at(-1);
  const { bottom } = useSafeAreaInsets();
  // Suppliers and drivers work with the bookings they get, everyone else with those they make.
  const works = account.role === 'supplier' || account.role === 'driver';
  const [form, setForm] = useState<BookingForm>(emptyForm);
  const [posting, setPosting] = useState(false);
  const recent = useBookings(account.id, refresh, works);
  const mine = useBookings(account.id, refresh);
  const received = useBookings(account.id, refresh, true);
  const [filter, setFilter] = useState<BookingFilter>(noFilter);
  const [filtering, setFiltering] = useState(false);
  const [bookingTab, setBookingTab] = useState<BookingTab>(works ? 'Booking Received' : 'Booking Posted');
  const list = bookingTab === 'Booking Posted' ? mine : received;
  const [chatTab, setChatTab] = useState<ChatTab>('Posted');
  const numbers = useLoad(loadMyDashboard, account.role);
  const { run } = useAction();
  const [unread, setUnread] = useState(0);
  const [search, setSearch] = useState('');

  // After a change, the screens show what the server has saved. Answers false when the person had to be logged out.
  const change = async (accepted: Promise<boolean>) => {
    const saved = await accepted;
    const result = await refresh();
    if (result === 'offline') throw new Error(NO_CONNECTION);
    if (result !== 'signedIn') return false;
    if (!saved) throw new Error('These details cannot be changed now.');
    return true;
  };

  const deleteAccount = async () => {
    try {
      await action('delete_my_account');
    } catch (error) {
      // An earlier try may have worked although its answer got lost. Then this login is over.
      if (!(error instanceof Refused) || (await refresh()) === 'signedIn') throw error;
    }
  };

  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => void (open.current = false);
  }, []);

  // Loads the bookings of the open screen, also after coming back from the details. While the person types a search,
  // it waits for a short pause.
  const isFirst = useRef(true);
  const searched = useRef('');
  useEffect(() => {
    if (page) return;
    if (tab === 'Market') {
      if (!isFirst.current) void numbers.again(true);
      // The first time, the login was checked a moment ago.
      void recent.load(noFilter, RECENT, isFirst.current);
      isFirst.current = false;
    }
    if (tab === 'My Bookings') {
      const typing = filter.search !== searched.current;
      const timer = setTimeout(
        () => {
          searched.current = filter.search;
          void list.load(filter);
        },
        typing ? 400 : 0,
      );
      return () => clearTimeout(timer);
    }
  }, [tab, !page, filter, bookingTab, works]);

  const showBookings = (chosen: BookingFilter) => {
    setFilter(chosen);
    setBookingTab(works ? 'Booking Received' : 'Booking Posted');
    setTab('My Bookings');
  };

  // Coming back from the details, the list is where the person left it.
  const scroll = useRef<ScrollView>(null);
  const position = useRef(0);
  const returnTo = useRef<number | null>(null);
  useEffect(() => {
    // Another tab starts at the top.
    position.current = 0;
    returnTo.current = null;
  }, [tab]);
  const show = (next: Page) => {
    if (!page) returnTo.current = position.current;
    setPages((now) => [...now, next]);
  };
  const back = () => setPages((now) => now.slice(0, -1));
  const openDetails = ({ id, own }: Pick<Booking, 'id' | 'own'>) =>
    show(
      account.role === 'admin' && !own ? { name: 'Admin', first: { name: 'Booking', id } } : { name: 'Details', id },
    );
  const chatAbout = (booking: Booking) => {
    const side = booking.own ? 'customer' : account.role === 'driver' ? 'driver' : 'supplier';
    void run('Chat not opened', () => openBookingChat(booking, side), (id) => show({ name: 'Chat', id }));
  };
  const chatWithSupport = () =>
    void run('Chat not opened', () => openChat('support'), (id) => show({ name: 'Chat', id }));

  // The red dot. The server also tells it at once, but a phone can lose that connection.
  const countNews = () => void countUnread().then((count) => open.current && setUnread(count), () => undefined);
  useEffect(countNews, [tab, pages.length]);
  useEffect(() => onChange('notifications', undefined, countNews), []);
  useEvery(60, countNews);

  // The pages ask the server again, so a notification opens nothing that the person may not see.
  const openNotice = (notice: Notice) => {
    if (!notice.read) void markNoticeRead(notice.id).then(countNews, () => undefined);
    const { chatId, bookingId } = notice;
    if (account.role === 'admin') {
      if (chatId) show({ name: 'Admin', first: { name: 'Chat', id: chatId } });
      else show({ name: 'Admin', first: bookingId ? { name: 'Booking', id: bookingId } : undefined });
    } else if (chatId) show({ name: 'Chat', id: chatId });
    else if (bookingId) show({ name: 'Details', id: bookingId });
  };
  const tapped = useRef<(id: string) => void>(() => undefined);
  tapped.current = (id) =>
    void run('Notification not opened', () => loadNotice(id), (notice) => {
      if (notice) openNotice(notice);
      else Alert.alert('Not available', 'This notification is not for the account that is logged in now.');
    });
  useEffect(() => {
    startPush().catch(() => undefined);
    const end = onTap(({ notification }) => notification && open.current && tapped.current(notification));
    // After a logout, the phone keeps nothing of this person and sends no position any more.
    return () => {
      end();
      forgetPictures();
      void stopSharing();
    };
  }, []);

  const goBackTo = (height: number) => {
    if (page || returnTo.current === null || height < returnTo.current) return;
    scroll.current?.scrollTo({ y: returnTo.current, animated: false });
    returnTo.current = null;
  };

  // Kept here and not on the screen, so that leaving the screen while it posts does not allow a second one.
  const waiting = useRef(false);
  const post = async () => {
    if (waiting.current) return;
    waiting.current = true;
    setPosting(true);
    try {
      const number = await postBooking(account.id, form);
      if (!open.current) return;
      setForm(emptyForm);
      // A new object, so that the list loads again even when it is open already.
      showBookings({ ...noFilter });
      const pickup = momentText(fromIndianTime(form.date, form.time));
      Alert.alert(
        'Booking posted',
        `Your booking ID is ${number}.\n\n${form.pickup.trim()} to ${form.drop.trim()}\n` +
          `${pickup}\n${form.trip}, ${vehicleName(form.vehicle)}\n\nThe fare is set when we confirm it.`,
      );
    } catch (error) {
      if (!open.current) return;
      const { message } = error as Error;
      // It may have been refused because the person was blocked or has another role now.
      if (message === NO_CONNECTION || (await refresh()) === 'signedIn') Alert.alert('Not posted', message);
    } finally {
      waiting.current = false;
      setPosting(false);
    }
  };

  const onCreate = account.role === 'customer' ? () => setTab('Post') : undefined;
  const noticeOf = ({ bookings, problem }: BookingList, retry: () => void) =>
    (problem || !bookings) && <ListNotice problem={problem} loading={!bookings} onRetry={retry} />;

  if (page?.name === 'Admin') {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar barStyle="light-content" />
        <AdminScreen account={account} first={page.first} onBack={back} onLogout={onLogout} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" />
      <KeyboardAvoidingView style={styles.app} behavior="padding">
        {page?.name === 'Chat' ? (
          <ConversationScreen account={account} chatId={page.id} onBack={back} />
        ) : (
          <ScrollView
            ref={scroll}
            key={page ? `${pages.length} ${page.name}` : tab}
            onScroll={({ nativeEvent }) => (position.current = nativeEvent.contentOffset.y)}
            scrollEventThrottle={100}
            onContentSizeChange={(_, height) => goBackTo(height)}
            contentContainerStyle={[styles.content, !page && { paddingBottom: NAV_SPACE + bottom }]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {page?.name === 'About' ? (
              <AboutScreen onBack={back} />
            ) : page?.name === 'Notifications' ? (
              <NotificationsScreen profileId={account.id} onOpen={openNotice} onBack={back} />
            ) : page?.name === 'Drivers' ? (
              <DriversScreen
                supplierId={account.id}
                onOpenChat={(id) => show({ name: 'Chat', id })}
                onBack={back}
              />
            ) : page?.name === 'Vehicles' ? (
              <VehiclesScreen supplierId={account.id} onBack={back} />
            ) : page?.name === 'Transactions' ? (
              <TransactionsScreen onBack={back} />
            ) : page?.name === 'Earnings' ? (
              <EarningsScreen onBack={back} />
            ) : page?.name === 'Codes' ? (
              <CodeSetupScreen onBack={back} />
            ) : page?.name === 'Delete Account' ? (
              <DeleteAccountScreen
                role={account.role}
                onDelete={deleteAccount}
                onDeleted={() => {
                  onLogout();
                  Alert.alert('Account deleted', 'Your account and your data are deleted. Thank you for travelling with us.');
                }}
                onBack={back}
              />
            ) : page?.name === 'Personal' ? (
              <PersonalInformationScreen
                account={account}
                onSave={(name, city) => change(savePersonalInformation(account.id, name, city))}
                onBack={back}
              />
            ) : page?.name === 'Supplier' ? (
              // Starts again with the saved text when the application is sent or its status changes.
              <SupplierApplicationScreen
                key={account.application?.status ?? 'none'}
                account={account}
                onSend={(businessName, city) => change(saveApplication(account, businessName, city))}
                onBack={back}
              />
            ) : page?.name === 'Details' ? (
              <BookingDetailsScreen
                account={account}
                bookingId={page.id}
                checkLogin={refresh}
                onChat={chatAbout}
                onBack={back}
              />
            ) : page ? (
              <InfoScreen
                page={page.name}
                onChat={account.role === 'admin' ? undefined : chatWithSupport}
                onBack={back}
              />
            ) : (
              <>
                {tab !== 'Market' && <BackToMarket onBack={() => setTab('Market')} />}
                {tab === 'Market' && (
                  <MarketScreen
                    name={account.name}
                    stats={statsOf(account.role, numbers.data)}
                    hasNews={unread > 0}
                    onNotifications={() => show({ name: 'Notifications' })}
                    onInfo={(name) => show({ name })}
                    onAdmin={account.role === 'admin' ? () => show({ name: 'Admin' }) : undefined}
                    bookings={recent.bookings}
                    notice={noticeOf(recent, () => void recent.load(noFilter, RECENT))}
                    search={search}
                    setSearch={setSearch}
                    onSearch={() => {
                      if (!search.trim()) return;
                      showBookings({ ...noFilter, search });
                      setSearch('');
                    }}
                    onFilter={() => {
                      showBookings({ ...noFilter, search });
                      setSearch('');
                      setFiltering(true);
                    }}
                    onOpen={openDetails}
                    onViewAll={() => showBookings(noFilter)}
                    onCreate={onCreate}
                  >
                    {account.role === 'driver' && typeof numbers.data?.available === 'boolean' && (
                      <DriverCard
                        available={numbers.data.available}
                        onChanged={() => void numbers.again(true)}
                        onOpen={(id) => openDetails({ id, own: false })}
                      />
                    )}
                    {account.role === 'customer' && <InviteCards onAccepted={() => void refresh()} />}
                  </MarketScreen>
                )}
                {tab === 'My Bookings' && (
                  <MyBookingsScreen
                    list={list}
                    notice={noticeOf(list, () => void list.load(filter))}
                    filter={filter}
                    setFilter={setFilter}
                    filtering={filtering}
                    setFiltering={setFiltering}
                    bookingTab={bookingTab}
                    setBookingTab={setBookingTab}
                    onOpen={openDetails}
                    onChat={chatAbout}
                    onCreate={onCreate}
                  />
                )}
                {tab === 'Post' && (
                  <CreateBookingScreen
                    account={account}
                    form={form}
                    setForm={setForm}
                    busy={posting}
                    onPost={() => void post()}
                    onAddName={() => show({ name: 'Personal' })}
                    onSupport={() => show({ name: 'Help & Support' })}
                    onBack={() => setTab('Market')}
                  />
                )}
                {tab === 'Chat' && (
                  <ChatScreen
                    role={account.role}
                    chatTab={chatTab}
                    setChatTab={setChatTab}
                    onOpen={(id) => show({ name: 'Chat', id })}
                  />
                )}
                {tab === 'Profile' && (
                  <ProfileScreen
                    account={account}
                    onPersonal={() => show({ name: 'Personal' })}
                    onSupplier={() => {
                      show({ name: 'Supplier' });
                      // It may have been approved since the app opened.
                      refresh().catch(() => undefined);
                    }}
                    onAbout={() => show({ name: 'About' })}
                    onAdmin={() => show({ name: 'Admin' })}
                    onOpen={(name) => show({ name })}
                    onLogout={onLogout}
                  />
                )}
              </>
            )}
          </ScrollView>
        )}
      </KeyboardAvoidingView>
      {!page && <BottomNav tab={tab} onChange={setTab} />}
    </SafeAreaView>
  );
}

// Android's back button returns to the first tab before it closes the app.
function BackToMarket({ onBack }: { onBack: () => void }) {
  useBack(onBack);
  return null;
}
