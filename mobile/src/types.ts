export type Tab = 'Market' | 'My Bookings' | 'Post' | 'Chat' | 'Profile';
export type TripType = 'One Way' | 'Round Trip';
export type BookingTab = 'Booking Posted' | 'Booking Received';
export type Booking = {
  id: string;
  status: string;
  from: string;
  to: string;
  trip: string;
  vehicle: string;
  amount: string;
  time: string;
};
