// The privacy policy. website/privacy-policy.html has the same text: "npm run website" writes it from here.
// It must match what the app really stores, so a new kind of data also needs a line here.
export const POLICY_DATE = '30 December 2026';

export const privacyPolicy: { title: string; text: string }[] = [
  {
    title: 'About this policy',
    text: `Shri Shyam Taxi is a taxi booking app from Dehradun, India. This page says what the app stores about you and why. Last changed on ${POLICY_DATE}.`,
  },
  {
    title: 'Your account',
    text: 'We store your mobile number, and your name and city if you enter them. You log in with a code that we send to your number by SMS.',
  },
  {
    title: 'Your bookings',
    text: 'We store the pickup and drop address, date, time, vehicle, your notes, the offers of drivers, the price and the status. For payments we store the amount, the date, the platform fee and the payment reference. The app never asks for your bank details, card or UPI PIN.',
  },
  {
    title: 'Drivers',
    text: 'For drivers we store the name, city, licence number, its last valid day, the car with its number, a photo of the licence and of the car papers, and a photo of the driver if they add one. The driver enters these. Only our office sees the papers.',
  },
  {
    title: 'Complaints',
    text: 'If you report someone, we store what you write and what we decided. The other person does not see who reported them.',
  },
  {
    title: 'Location',
    text: 'The app uses the location of drivers only, and only after the driver taps the button to share it for a trip. The customer of that trip and our office can see it. We keep only the latest position and delete it when the trip ends. If the driver allows it, sharing goes on while the app is in the background, and the phone shows this. We do not collect the location of customers.',
  },
  {
    title: 'Chats and photos',
    text: 'We store the messages and pictures you send in the app. The other person in the chat can see them. Our office sees the support chats. The app gets only the pictures that you choose.',
  },
  {
    title: 'Notifications',
    text: 'If you allow notifications, we store the address of your phone for them. You can turn them off at any time.',
  },
  {
    title: 'Who sees your data',
    text: 'Our office, to run your trips. Drivers see the places, time and notes of an open booking, but not your name or number. Only the driver you choose sees these, until the trip is paid. A customer sees the name, photo, vehicle type and number of trips of a driver with an offer, and the mobile number and car number after choosing them. We do not sell your data and show no advertising.',
  },
  {
    title: 'Companies that work for us',
    text: 'Supabase stores the data, on servers in Mumbai, India. MSG91 sends the login codes by SMS. Expo, Google and Apple deliver the notifications. They get only what they need for this.',
  },
  {
    title: 'How long we keep it',
    text: 'As long as you have an account. A list of the numbers that asked for a login code is kept for about one day.',
  },
  {
    title: 'Deleting your account',
    text: 'Open Profile and tap Delete Account. Your name, number, addresses, chats, pictures and login are then deleted. Pictures can take some days. We keep the records of past trips and payments without your name, number and addresses, because a business has to keep its accounts. If you cannot open the app, call us and we delete the account for you.',
  },
  {
    title: 'Your rights',
    text: 'You can see and correct your name and city in your profile. You can ask us what we store about you, ask us to correct or delete it, and complain to us.',
  },
  {
    title: 'Contact',
    text: 'Shri Shyam Taxi, Dehradun. Phone: 8433062980. You can also use the support chat in the app.',
  },
];
