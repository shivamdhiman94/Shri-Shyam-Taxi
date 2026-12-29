export type Role = 'customer' | 'supplier' | 'driver' | 'admin';
// The signed-in person. The name is empty until they enter one. The phone number starts with +91.
export type Account = {
  id: string;
  role: Role;
  name: string | null;
  phone: string | null;
  city: string | null;
  application: Application | null;
};
export type ApplicationStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
// To become a supplier. A person has one at most, and only an admin changes its status.
export type Application = { businessName: string; city: string; status: ApplicationStatus };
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
