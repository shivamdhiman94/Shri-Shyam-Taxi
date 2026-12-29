# Test project

`shri-shyam-taxi-test` is a second, free Supabase project. Test people for every role can sign in there without an
SMS, so the app and the access rules can be tried together. The real project is `shri-shyam-taxi`, and nothing here
touches it.

## Rules

- **Only made-up people, numbers and bookings.** The codes are fixed and never expire, so whoever knows one can sign in.
- **Never commit `.env` or `mobile/.env.local`.** Git ignores both.
- **Passing here does not prove that real SMS works.** This project cannot send any.

## Sign in to the app

While `mobile/.env.local` exists, the app on this computer uses the test project. After adding or deleting that file,
start Expo again. The numbers to type and their OTPs are in `.env`. `NEW_PERSON` has no account, for trying the
first login. The password there is only for the tests of the server: the app has no password.

To make it again, copy the address and the key from `.env`:

```
EXPO_PUBLIC_SUPABASE_URL=(the value of SUPABASE_URL)
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=(the value of SUPABASE_PUBLISHABLE_KEY)
```

**Delete `mobile/.env.local` before making an app file (APK) on this computer.** Otherwise that app uses the test
project. Builds in the Expo cloud do not get the file, because Git ignores it.

## Tests

Run them in this folder. The first time, run `npm install` and `npx supabase login`.

| Command | Checks | What it does |
|---|---|---|
| `npm run test:database` | 934 | Every file in `../tests`. Each one is undone at the end. Needs all migrations, so run `npm run setup` first after a new one |
| `npm run test:roles` | 126 | Signs in as customer, supplier, driver and admin through the web API, and takes a booking from the first step to the payment. **It first deletes everything in the test project except the vehicle types**, and leaves its test people for the app |
| `npm run test:app` | 329 | The code of the app for every role: login, own name and city, supplier application, bookings, and attempts to change what is not allowed. Runs after `test:roles` and puts its changes back. `node app-login.mjs bookings` runs only the bookings |
| `npm run test:work` | 114 | The code of the app for Steps 3 to 7: admin code, fare, assignment, trip steps, live location, chat with images, payments, reports, export, notifications. Runs after `test:roles` |
| `npm run test:scheduler` | 3 | Waits up to six minutes until the scheduler of the test project expires a booking by itself. Run it alone, after `test:roles` |

`npm run phone` plays the admin during a [test on a phone](../../docs/PHONE-TEST.md).

`npm test` runs the first four, one after another, because they share the test people. `phone.mjs` lets the app's code run
without a phone, with stand-ins for its storage, location and notifications.

Not covered here:

- An OTP expires and works only once. Supabase accepts the code of a test number at any time, so the
  [login tests](../local-test/login/README.md) cover this.
- Real SMS, real push notifications, and the app on a phone.

## Set up again

- **After a new migration or a change of `setup.mjs`:** `npm run setup` applies it. It deletes nothing and keeps the codes and the password.
- **Paused:** Supabase pauses a free project after a week without use. Restore it in the dashboard.
- **Deleted:** make a new free project with the same name in the dashboard, then run `npm run setup` and make
  `mobile/.env.local` again.

`setup.mjs` takes the login settings from `../config.jsonc`, without the SMS hook, and changes four things: phone
sign-in is on, each test number has a fixed code, the details of the SMS company are not real, and more OTPs may be
checked in five minutes, because the tests sign in often.

## Protection of the real project

- The scripts look the project up by its name, and stop if its address is the one in `mobile/.env`.
- `test:roles` deletes nothing if any account has a number that does not start with 6400000.
