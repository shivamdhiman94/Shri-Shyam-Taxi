import type { Chat } from '../types';

// Demo data only. These people and messages are made up.
export const demoChats: Chat[] = [
  {
    id: 'rohit',
    name: 'Rohit Sharma',
    last: 'Perfect, see you there!',
    time: '2:39 PM',
    unread: 1,
    photo: require('../../assets/app/person-1.png'),
    tab: 'Posted',
  },
  {
    id: 'amit',
    name: 'Amit Singh',
    last: 'Booking confirmed ✅',
    time: '1:15 PM',
    unread: 0,
    photo: require('../../assets/app/person-2.png'),
    tab: 'Posted',
  },
  {
    id: 'rajesh',
    name: 'Driver Rajesh',
    last: 'On my way...',
    time: 'Yesterday',
    unread: 0,
    photo: require('../../assets/app/car-right.png'),
    tab: 'Posted',
  },
  {
    id: 'neha',
    name: 'Neha Verma',
    last: 'Thanks!',
    time: 'Yesterday',
    unread: 0,
    photo: require('../../assets/app/person-4.png'),
    tab: 'Posted',
  },
  {
    id: 'support',
    name: 'Shri Shyam Taxi Support',
    last: 'Welcome to Shri Shyam Taxi support. This is a demo conversation.',
    time: 'Today',
    unread: 0,
    photo: require('../../assets/app/logo-badge.png'),
    tab: 'Received',
  },
];
