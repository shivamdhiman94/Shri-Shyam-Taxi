import type { Booking } from '../types';

// Demo data only. Not real bookings.
export const sampleBookings: Booking[] = [
  {
    id: '3970481',
    status: 'Open',
    from: 'Saharanpur',
    to: 'Delhi',
    trip: 'One Way',
    vehicle: 'Ertiga',
    amount: '₹4,000',
    time: 'Today @ 01:30 PM',
  },
  {
    id: '3956285',
    status: 'Ended',
    from: 'New Delhi',
    to: 'Agra',
    trip: 'One Way',
    vehicle: 'Sedan',
    amount: '₹6,000',
    time: 'Yesterday @ 07:00 PM',
  },
  {
    id: '3947145',
    status: 'Expired',
    from: 'Rishikesh',
    to: 'Mussoorie',
    trip: 'Round Trip',
    vehicle: 'SUV',
    amount: 'Quote best price',
    time: 'Dec 27 @ 06:00 AM',
  },
];
