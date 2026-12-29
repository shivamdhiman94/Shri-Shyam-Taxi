export type Tab = 'Market' | 'My Bookings' | 'Post' | 'Chat' | 'Profile';
export type TripType = 'One Way' | 'Round Trip';
export type BookingTab = 'Booking Posted' | 'Booking Received';
export type ChatTab = 'Posted' | 'Received';
export type Chat = {
  id: string;
  name: string;
  last: string;
  time: string;
  unread: number;
  photo: number;
  tab: ChatTab;
};
export type Booking = {
  id: string;
  status: string;
  from: string;
  to: string;
  trip: string;
  vehicle: string;
  amount: string;
  day: string;
  time: string;
  drivers: number;
  unread: number;
};
