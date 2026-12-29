 # Shri Shyam Taxi — Phase 1 UI/UX Starter

An Android and iOS taxi marketplace app built with React Native + Expo from one shared codebase. Mobile only: there is no admin website. Admin / Owner features belong inside the app, shown by user role.

## Project structure

- `mobile/` — Expo + React Native + TypeScript app (customer/supplier UI prototype)
- `shared/` — shared vehicle options, booking types and brand constants
- `docs/` — Phase 1 scope and design notes
- `admin/` — out of scope: an earlier web dashboard prototype, not used by the app and not maintained

## Phase 1 scope

- Reference-inspired layout and navigation
- Brand: Shri Shyam Taxi
- Owner/support contact: 8433062980
- One Way and Round Trip booking types
- Vehicle options: Hatchback, Sedan, Ertiga, SUV, INNOVA, INNOVA CRYSTA, FORCE Traveller, Bus
- Sample/demo data only; no backend, OTP provider, payment gateway or live chat connected

## Run mobile app

```bash
cd mobile
npm install
npx expo start
```

## Run admin website

```bash
cd admin
npm install
npm run dev
```

See each app's README for details. Use Node.js LTS.
