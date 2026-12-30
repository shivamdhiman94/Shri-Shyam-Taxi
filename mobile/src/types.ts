export type Role = 'customer' | 'driver' | 'admin';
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
// To become a driver. A person has one at most, and only an admin decides about it. The note says why it was refused.
export type Application = { status: ApplicationStatus; note: string | null };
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
  // Only in the history of bookings from before the marketplace.
  | 'confirmed'
  | 'assigned'
  | 'on_trip'
  | 'payment_due'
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
  // The price of the driver whom the customer chose. Empty before that.
  fare: number | null;
  notes: string | null;
  // What the platform keeps of the fare.
  fee: number | null;
  // The signed-in person posted it. Otherwise they are its driver.
  own: boolean;
  // How many drivers offer a price. Only for own open bookings.
  offers: number;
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

export type Step = 'arriving' | 'arrived' | 'start' | 'end';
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
  driverPhoto: string | null;
  acceptedAt: Date | null;
  arrivingAt: Date | null;
  arrivedAt: Date | null;
};
export type Position = { latitude: number; longitude: number; accuracy: number | null; at: Date };
// Which numbers there are depends on the role.
export type Dashboard = {
  active?: number;
  completed?: number;
  total?: number;
  open?: number;
  month_earned?: number;
  available?: boolean | null;
  applications?: number;
  complaints?: number;
};
export type Earning = { number: number; paidAt: Date; fare: number; fee: number; amount: number };

// Marketplace ------------------------------------------------------------------------------------------

export type Rules = { platform_fee: number; test_payments: boolean };
// What a driver sees of a booking before the customer chose them: no name and no number.
export type OpenBooking = Pick<
  Booking,
  'id' | 'number' | 'trip' | 'vehicle' | 'from' | 'to' | 'pickupAt' | 'returnAt' | 'notes' | 'offers'
> & {
  // The own offer, or nothing.
  myPrice: number | null;
  myNote: string | null;
};
// What a customer sees of a driver before choosing: no number and no number plate.
export type Offer = {
  id: string;
  driver: string;
  photo: string | null;
  vehicle: string;
  model: string | null;
  price: number;
  note: string | null;
  trips: number;
};
export type Reason = 'behaviour' | 'unsafe' | 'late' | 'price' | 'payment' | 'other';
export type Complaint = {
  id: string;
  reason: Reason;
  details: string | null;
  closed: boolean;
  answer: string | null;
  at: Date;
};
// The licence and the car of the signed-in person.
export type DriverAccount = {
  driverId: string;
  name: string;
  city: string;
  licence: string;
  licenceUntil: string;
  vehicle: string;
  registration: string;
  model: string | null;
  licencePhoto: string | null;
  carPhoto: string | null;
  photo: string | null;
};
export type DriverForm = {
  name: string;
  city: string;
  licence: string;
  licenceUntil: string;
  vehicle: string;
  registration: string;
  model: string;
};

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
  drivers: number;
  applications: number;
  complaints: number;
  paid: number;
  fees: number;
  months: { month: string; bookings: number }[];
};
export type AdminBooking = Omit<Booking, 'driver' | 'own' | 'offers' | 'fee'> & {
  postedAt: Date;
  customerId: string;
  customer: string | null;
  customerPhone: string | null;
  // The person who drives.
  driverId: string | null;
  driver: string | null;
  car: string | null;
  received: number;
};
export type Payment = {
  id: string;
  amount: number;
  // "cash" and "upi" are from before the payment in the app.
  method: 'cash' | 'upi' | 'online';
  reference: string | null;
  status: 'received' | 'refunded' | 'void';
  fee: number | null;
  driverAmount: number | null;
  at: Date;
  booking: number | null;
};
export type Person = {
  id: string;
  name: string | null;
  phone: string | null;
  status: 'active' | 'blocked';
  city: string | null;
  driver: boolean;
  since: Date;
};
export type AdminDriver = Omit<DriverAccount, 'driverId' | 'licence' | 'licenceUntil' | 'vehicle' | 'registration'> & {
  id: string;
  status: ApplicationStatus;
  phone: string | null;
  blocked: boolean;
  licence: string | null;
  licenceUntil: string | null;
  vehicle: string | null;
  registration: string | null;
  note: string | null;
  since: Date;
  trips: number;
  complaints: number;
};
export type Outcome = 'none' | 'warned' | 'blocked';
export type AdminComplaint = Complaint & {
  bookingId: string;
  booking: number;
  outcome: Outcome | null;
  reporterId: string;
  reporter: string | null;
  reporterPhone: string | null;
  byCustomer: boolean;
  againstId: string;
  against: string | null;
  againstPhone: string | null;
  againstBlocked: boolean;
  // About this person so far, with this one.
  complaints: number;
  warnings: number;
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
  completed: number;
  cancelled: number;
  paid: number;
  fees: number;
  driver_amount: number;
  unpaid_trips: number;
  unpaid: number;
  complaints: number;
  drivers: { name: string; completed: number; cancelled: number; earned: number }[];
};
