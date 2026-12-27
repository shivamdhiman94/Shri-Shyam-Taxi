export const BRAND = {
  name: 'Shri Shyam Taxi',
  phone: '8433062980',
  colors: {
    orange: '#F5A000',
    orangeDark: '#E58D00',
    navy: '#14264B',
    background: '#F7F6F4',
    surface: '#FFFFFF',
    text: '#242936',
    muted: '#777D89',
    border: '#E9E6E1',
    green: '#168A45',
    red: '#C94B45',
  },
} as const;

export const VEHICLE_TYPES = [
  'Hatchback', 'Sedan', 'Ertiga', 'SUV', 'INNOVA', 'INNOVA CRYSTA', 'FORCE Traveller', 'Bus',
] as const;

export type VehicleType = (typeof VEHICLE_TYPES)[number];
export type TripType = 'One Way' | 'Round Trip';
export type BookingStatus = 'Open' | 'Ended' | 'Expired';
