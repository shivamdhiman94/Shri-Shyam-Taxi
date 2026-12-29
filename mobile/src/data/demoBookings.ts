import type { Booking } from '../types';

// Demo data only. Not real bookings.
export const marketBookings: Booking[] = [
  {
    id: '3970481',
    status: 'Open',
    from: 'Saharanpur',
    to: 'Delhi',
    trip: 'One Way',
    vehicle: 'Ertiga',
    amount: '₹4,000',
    day: 'Today',
    time: '01:30 PM',
    drivers: 0,
    unread: 0,
  },
  {
    id: '3956285',
    status: 'Ended',
    from: 'New Delhi',
    to: 'Agra',
    trip: 'One Way',
    vehicle: 'Sedan',
    amount: '₹6,000',
    day: 'Yesterday',
    time: '07:00 PM',
    drivers: 7,
    unread: 3,
  },
  {
    id: '3947145',
    status: 'Expired',
    from: 'Rishikesh',
    to: 'Mussoorie',
    trip: 'Round Trip',
    vehicle: 'SUV',
    amount: 'Quote best price',
    day: 'Dec 27, 2026',
    time: '06:00 AM',
    drivers: 6,
    unread: 10,
  },
];

export const myBookings: Booking[] = [
  { ...marketBookings[2], id: '3970481', to: 'Delhi' },
  marketBookings[1],
  { ...marketBookings[1], id: '3947115', status: 'Expired', drivers: 13, unread: 5 },
];
