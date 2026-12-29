export type Role = 'customer' | 'supplier' | 'driver' | 'admin';
// The signed-in person. The name is empty until they enter one. The phone number starts with +91.
export type Account = {
  id: string;
  role: Role;
  name: string | null;
  phone: string | null;
  city: string | null;
  application: Application | null;
  // The owner has prepared this account for an authenticator app, the first step to become an admin.
  maySetUpCodes: boolean;
};
export type ApplicationStatus = 'pending' | 'approved' | 'rejected' | 'suspended';
// To become a supplier. A person has one at most, and only an admin changes its status.
export type Application = { businessName: string; city: string; status: ApplicationStatus };
export type Tab = 'Market' | 'My Bookings' | 'Post' | 'Chat' | 'Profile';
export type TripType = 'One Way' | 'Round Trip';
export type BookingTab = 'Booking Posted' | 'Booking Received';
export type ChatTab = 'Posted' | 'Received';
export type ChatKind = 'support' | 'customer_supplier' | 'customer_driver' | 'supplier_driver' | 'booking';
export type Chat = {
  id: string;
  kind: ChatKind;
  // The number of the booking it is about.
  booking: number | null;
  title: string;
  // Someone else posted the booking or asked support.
  received: boolean;
  last: string;
  lastIsMine: boolean;
  at: Date | null;
  unread: number;
  // Whether something can still be written.
  open: boolean;
  // When the other side last read it.
  readAt: Date | null;
};
export type Message = {
  id: string;
  clientId: string;
  senderId: string | null;
  // The name, only for admins.
  sender: string | null;
  text: string;
  image: string | null;
  at: Date;
  state: 'sent' | 'sending' | 'failed';
};
export type BookingStatus =
  | 'pending'
  | 'confirmed'
  | 'assigned'
  | 'on_trip'
  | 'completed'
  | 'cancelled'
  | 'expired';
export type Driver = { name: string; car: string | null; model: string | null };
export type Booking = {
  id: string;
  // The short number people see and quote on the phone.
  number: number;
  status: BookingStatus;
  trip: TripType;
  vehicle: string;
  from: string;
  to: string;
  pickupAt: Date;
  returnAt: Date | null;
  // Empty until an admin confirms the booking.
  fare: number | null;
  notes: string | null;
  // The signed-in person posted it. Otherwise it is assigned to them.
  own: boolean;
  // "unknown" when the server gave no answer.
  driver: Driver | null | 'unknown';
};
export type BookingDetails = Booking & {
  history: { status: BookingStatus; fare: number | null; note: string | null; at: Date }[];
};
// No statuses means all of them, and no trip type means both. Dates are pickup dates in Indian time, or empty.
export type BookingFilter = {
  search: string;
  statuses: BookingStatus[];
  trip: TripType | null;
  from: string;
  to: string;
};
// What the customer fills in. Dates and times are Indian time, see data/bookingRules.ts.
export type BookingForm = {
  trip: TripType;
  vehicle: string;
  pickup: string;
  drop: string;
  date: string;
  time: string;
  returnDate: string;
  returnTime: string;
  notes: string;
};

// Trips ----------------------------------------------------------------------------------------------

export type Step = 'accepted' | 'arriving' | 'arrived' | 'start' | 'complete';
export type Contacts = {
  customerName: string | null;
  customerPhone: string | null;
  driverName: string | null;
  driverPhone: string | null;
  car: string | null;
  model: string | null;
  due: number | null;
};
export type Progress = {
  supplierName: string;
  driverPhoto: string | null;
  acceptedAt: Date | null;
  arrivingAt: Date | null;
  arrivedAt: Date | null;
};
export type Position = { latitude: number; longitude: number; accuracy: number | null; at: Date };
export type CrewChoice = {
  kind: 'driver' | 'vehicle';
  id: string;
  name: string;
  vehicle: string | null;
  usualVehicleId: string | null;
  // Why they cannot be chosen.
  problem: string | null;
};
// Which numbers there are depends on the role.
export type Dashboard = {
  active?: number;
  pending?: number;
  completed?: number;
  total?: number;
  month_completed?: number;
  month_fares?: number | null;
  vehicles?: number;
  drivers?: number;
  available?: boolean | null;
};
export type Earning = { number: number; completedAt: Date; driver: string | null; fare: number; received: number };

export type DriverRecord = {
  id: string;
  supplierId: string;
  supplier: string | null;
  hasLogin: boolean;
  name: string;
  phone: string;
  licence: string | null;
  licenceUntil: string | null;
  active: boolean;
  available: boolean;
  usualVehicleId: string | null;
  photo: string | null;
};
export type DriverForm = {
  name: string;
  phone: string;
  licence: string;
  licenceUntil: string;
  usualVehicleId: string | null;
};
export type Car = {
  id: string;
  supplierId: string;
  supplier: string | null;
  vehicle: string;
  registration: string;
  model: string | null;
  active: boolean;
};
export type CarForm = { vehicle: string; registration: string; model: string };

// Notifications ----------------------------------------------------------------------------------------

export type Notice = {
  id: string;
  kind: 'general' | 'booking' | 'chat' | 'admin';
  title: string;
  text: string;
  bookingId: string | null;
  chatId: string | null;
  read: boolean;
  at: Date;
};
export type NoticeSettings = { bookings: boolean; chat: boolean };

// Admin --------------------------------------------------------------------------------------------------

export type AdminDashboard = {
  statuses: Record<BookingStatus, number>;
  total: number;
  posted_today: number;
  pickups_today: number;
  customers: number;
  suppliers: number;
  applications: number;
  drivers: number;
  received: number;
  months: { month: string; bookings: number }[];
};
export type AdminBooking = Omit<Booking, 'driver' | 'own'> & {
  postedAt: Date;
  customerId: string;
  customer: string | null;
  customerPhone: string | null;
  supplierId: string | null;
  supplier: string | null;
  driverId: string | null;
  driver: string | null;
  carId: string | null;
  car: string | null;
  received: number;
};
export type Payment = {
  id: string;
  amount: number;
  method: 'cash' | 'upi';
  reference: string | null;
  status: 'received' | 'refunded' | 'void';
  note: string | null;
  at: Date;
  booking: number | null;
};
export type PaymentForm = { amount: string; method: 'cash' | 'upi'; reference: string };
export type Person = {
  id: string;
  name: string | null;
  phone: string | null;
  status: 'active' | 'blocked';
  city: string | null;
  supplier: boolean;
  since: Date;
};
export type SupplierStatus = ApplicationStatus;
export type SupplierRecord = {
  id: string;
  business: string;
  city: string;
  status: SupplierStatus;
  name: string | null;
  phone: string | null;
  blocked: boolean;
  since: Date;
};
export type Activity = {
  id: number;
  action: string;
  type: string;
  record: string;
  previous: Record<string, unknown>;
  current: Record<string, unknown>;
  changed: string[];
  who: string;
  at: Date;
};
export type Report = {
  posted: number;
  statuses: Record<BookingStatus, number>;
  trips: { one_way: number; round_trip: number };
  vehicles: { name: string; bookings: number }[];
  periods: { start: string; bookings: number }[];
  fares_recorded: number;
  completed: number;
  completed_fares: number;
  cancelled: number;
  received: number;
  received_cash: number;
  received_upi: number;
  refunded: number;
  unpaid_trips: number;
  unpaid: number;
  suppliers: { name: string; completed: number; cancelled: number; fares: number; received: number }[];
  drivers: { name: string; supplier: string; completed: number; cancelled: number }[];
};
