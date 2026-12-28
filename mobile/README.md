# Mobile app

Expo + React Native + TypeScript prototype for Android and iOS.

```bash
npm install
npm run dev
```

Needs Node.js 20.19.4 or newer. Older versions show `EBADENGINE` warnings.

Scan the QR code with Expo Go, or press `a` to open an Android emulator. The phone and computer must be on the same Wi-Fi. This project uses Expo SDK 54, so Expo Go must be the SDK 54 version: https://expo.dev/go?sdkVersion=54&platform=android&device=true

Login needs a Supabase project. Copy `.env.example` to `.env` and fill it in; without it the app shows
"Login is not set up yet". See `../supabase/functions/send-sms/README.md`. Bookings and chat are still demo data.
