# Phase 3: connecting the app to the database

**Status, 29 December 2026: Steps 1 to 7 are built. The database changes of Steps 2 to 7 are only on the
test project. Push notifications still need the owner's setup. Step 8 is not approved yet.**
[Steps 3 to 7](STEPS-3-7.md) says what was built and what is open. The sections on Steps 3 to 7 below are the plan from
before.

Phase 2 made the database and the login. It is paused, and real SMS is still missing
([Login and OTP](OTP-LOGIN.md)). Phase 3 connects the rest of the app. It is steps 5 to 12 of the roadmap that the
owner approved on 27 December 2026, with the same names and order. Online payments are not part of it. Live
location was added to Step 4 later.

| Step (roadmap step) | Approved scope | Database today | App today |
|---|---|---|---|
| 1. Roles and profile (5) | Role-based screens, Personal Information | Ready | Connected |
| 2. Bookings (6) | Create, list, search, filter, cancel, date and time pickers | Ready on the test project. The real project still needs [two migration files](BOOKING-MIGRATION.md) | Connected |
| 3. Admin area (7) | Manage bookings, customers, suppliers, drivers, vehicles | Ready on the test project | Connected |
| 4. Assignment and tracking (8) | Assign driver and vehicle, live status, live location | Ready on the test project | Connected |
| 5. Chat (9) | Customer, supplier, driver and admin | Ready on the test project | Connected |
| 6. Notifications (10) | Booking and chat alerts | Ready on the test project. The sending function is not deployed | List connected. Push needs Firebase and a new build |
| 7. Reports and remaining menus (11) | Real stats and earnings, policy pages | Ready on the test project | Connected. The privacy policy is a draft. Four unfinished menus are hidden |
| 8. Release (12) | Security review, logo, test APK, Play Store, iOS | [Account deletion](ACCOUNT-DELETION.md) ready on this computer, not yet on the test project | Icon and start screen ready, no store build |

## Rules

- The owner approves every task before it starts. Each task ends with tests and a report.
- Nothing is committed, pushed, deployed or published without the owner's approval.
- A new migration goes to the [test project](../supabase/test-project/README.md) first, and to the real project only
  after the owner approves it.
- The design stays as the owner approved it. New screens use the same colours, icons and parts.
- Passing on the test project does not prove that real SMS works. Its codes are fixed and it sends nothing.

## Needed from the owner

| What | Before |
|---|---|
| An authenticator app on the admin's phone | Step 3 |
| May suppliers and drivers see the fare, and what does a supplier earn? | Step 4 |
| A Firebase project | Step 6 |
| UPI ID and texts for the policy pages | Step 7 |
| What My Network, Offers & Contest, Car Insurance and Language should do | Step 7 |
| MSG91, DLT and real SMS (Phase 2) | Step 8, and any real use |
| Play Console and Apple Developer accounts | Step 8 |

**"Popular Bookings" and "6 drivers"** belong to an open marketplace, where many drivers answer a booking. The approved
flow is another one: the admin confirms and assigns. So the owner decided on 29 December 2026 to show the person's own
"Recent Bookings" and the "Assigned Driver" instead.

## Step 1. Roles and profile

New files are named in `code style`. They are inside `mobile/src/` unless another folder is given.

### 1.1 Test project: done

Test people for every role can now sign in without an SMS, on a second, free Supabase project with made-up data.

| Tested | Where | Result |
|---|---|---|
| 575 database checks | Test project | All passed |
| 96 role checks: sign-up, login and a whole booking, through the web API | Test project | All passed |
| 28 checks of the app's own login code, run on a computer (more since 1.2) | Test project | All passed |
| 44 login checks and 34 checks of the admin's second step | Only locally, with the real Supabase Auth server | All passed |

- **New files:** [supabase/test-project](../supabase/test-project/README.md),
  [supabase/local-test/login](../supabase/local-test/login/README.md) and this plan. `mobile/.env.local` and
  `supabase/test-project/.env` exist only on this computer.
- **Unchanged:** the real project, `mobile/.env`, and all code and screens of the app.
- **Learned:** Supabase accepts the code of a test number at any time. That a real OTP expires after 2 minutes and works
  only once is therefore tested only locally.
- **Learned:** the login settings in [config.jsonc](../supabase/config.jsonc) work on a Supabase project, also the four
  that are still open on the real one. Only the SMS hook was left out.
- **Not tested:** real SMS, and the app on a phone.

### 1.2 Role and shared connection: done

The app now knows the role, name and number of the person, also after a restart, and all screens share one connection.
Committed only on this computer, as `44987e4`.

- **Files:** changed [auth.ts](../mobile/src/auth/auth.ts), [App.tsx](../mobile/App.tsx) and
  [types.ts](../mobile/src/types.ts); new `api/supabase.ts`, `api/account.ts`
- **Fixed on the way:** a person who was blocked could still open the app after a restart.
- **Tested:** each role after login and after a restart, blocked accounts, no internet, and all login tests again.

### 1.3 Profile and menus by role: done

Everyone sees their own name, number and menus, can save name and city, and customers can apply as a supplier.
The app files are committed only on this computer, as `510a8d5`.

| Menu | Who sees it | What it opens |
|---|---|---|
| Personal Information | Everyone | Name and city. The number is shown but locked |
| Manage Drivers, Manage Vehicles | Suppliers | A popup until Step 3 |
| Payment Methods, Transactions | Customers, suppliers | A popup until Step 7 |
| Become a verified supplier | Customers | The application |
| Admin Panel | Admins | The dashboard with sample data |
| My Network, Offers & Contest, Language, Privacy Policy, App Tutorials, Help & Support | Everyone | A popup until Step 7 |
| About Us, Logout | Everyone | As before |

- **Supplier application:** business name and city, without documents. It waits as "pending" and can be corrected until
  the admin decides. There is only one per person. After the approval, the supplier menus appear.
- **Protected by the database, not by the app:** nobody can approve the own application, apply twice or for someone
  else, or change the own number, status or role. The rules existed already, so no migration was needed.
- **An admin may edit everyone** after the second step. So each save in the app names the one person it is for.
- **Files:** changed [ProfileScreen.tsx](../mobile/src/screens/ProfileScreen.tsx),
  [MarketScreen.tsx](../mobile/src/screens/MarketScreen.tsx), [App.tsx](../mobile/App.tsx),
  [account.ts](../mobile/src/api/account.ts), [types.ts](../mobile/src/types.ts) and
  [app-login.mjs](../supabase/test-project/app-login.mjs); new `screens/PersonalInformationScreen.tsx`,
  `screens/SupplierApplicationScreen.tsx`, `components/FormField.tsx`

| Tested | Where | Result |
|---|---|---|
| 96 role checks | Test project | All passed |
| 149 checks of the app's own code: 62 for the login, 87 for this step | Test project | All passed |
| 83 checks of the real screens: menus, saving, application, Back, no internet | Chrome, with the test project | All passed |
| The 7 screens that should look the same | Chrome | Same in every pixel |
| Android and iOS bundles | This computer | Made without errors |

- **Not tested:** the app on a real phone, for example the Back button and the keyboard. That needs Expo Go.
- **Open:** the app has no page to approve applications before Step 3.2, so on the real project they stay "pending".
- **Open:** 12 active bookings, ₹48,000 and 8 vehicles on Market are still sample numbers, until Step 7.

## Step 2. Bookings

Done on 29 December 2026, not committed. The migration is **not applied to the real project**, and the new app cannot
post a booking there before that ([instructions](BOOKING-MIGRATION.md)). A second file corrects it: explicit rights, and
a reason needs a visible character. Both files are applied to the test project only.

### 2.1 Create a booking

- **Form:** One Way or Round Trip, the eight vehicles, pickup, drop, date and time from the phone's own picker, and
  optional notes. Name and mobile number come from the account and are locked. Without a name, the app asks for it.
- **Dates:** any future time up to one year ahead, in Indian time. A round trip needs a return after the pickup.
  Changing to One Way clears the return.
- **After posting:** a message with the booking ID, places, time, trip and vehicle.
- **Other roles** see "Only customers can create a booking."
- **Protected by the database, not by the app:** customers book only for themselves, always as "pending" and without a
  fare, and cannot change, confirm, assign or delete a booking.
- **New package:** `@react-native-community/datetimepicker` 8.4.4. The existing APK does not contain it, so it needs a
  new build.

### 2.2 Details, search, filter and cancel

- **My Bookings:** the person's own bookings, 20 at a time with "Load More". Quick choices: Pending, Upcoming
  (confirmed, assigned, on trip), Past (completed, expired) and Cancelled.
- **Search and filters** run in the database and work together: ID, pickup, drop, every status, trip type and pickup
  dates.
- **Details:** everything on the booking, the assigned driver and car, and the status history with fares and reasons.
- **Cancel:** until the trip starts, with a reason and a question before it.
- **Market:** the latest three bookings. Its search and filter button open My Bookings.
- **Assigned Driver:** name and car while the booking is assigned or on trip. The phone number of the driver is not
  requested, see 4.2. **Booking Received** stays empty until Step 4.1.

### 2.3 Expiry, booking limit and duplicates

- **Limit:** 5 open bookings for a customer, decided by the owner. Open means pending, confirmed, assigned or on trip.
  There is no daily limit. The database counts, also when requests arrive at the same moment.
- **Expiry:** every 5 minutes, pending bookings whose pickup time has passed become expired. Nobody can start this from
  the app. The log holds only the time and the number of bookings.
- **Duplicates:** each form has an id that every retry sends again. The database saves only one booking for it.

### Files of Step 2

- **Changed:** [App.tsx](../mobile/App.tsx), [package.json](../mobile/package.json) with its lock file,
  [types.ts](../mobile/src/types.ts), [account.ts](../mobile/src/api/account.ts),
  [SearchBar.tsx](../mobile/src/components/SearchBar.tsx), [vehicles.ts](../mobile/src/data/vehicles.ts),
  [CreateBookingScreen.tsx](../mobile/src/screens/CreateBookingScreen.tsx),
  [MarketScreen.tsx](../mobile/src/screens/MarketScreen.tsx),
  [MyBookingsScreen.tsx](../mobile/src/screens/MyBookingsScreen.tsx), and the database tests 01, 04 and 07
- **New in `mobile/src`:** `api/bookings.ts`, `components/AssignedDriver.tsx`, `components/BookingFilters.tsx`,
  `components/DateTimeField.tsx`, `data/bookingRules.ts`, `data/useBookings.ts`, `screens/BookingDetailsScreen.tsx`
- **New in `supabase`:** `migrations/20261229100000_booking_protection.sql`,
  `migrations/20261229120000_booking_protection_hardening.sql`, `tests/13_booking_protection_test.sql`,
  `local-test/booking-protection.mjs`
- **Deleted:** `mobile/src/data/demoBookings.ts`

### Tests of Step 2

| Tested | Where | Result |
|---|---|---|
| 644 database checks | This computer and the test project | All passed |
| 23 checks of the protection with many connections, and of the undo | This computer | All passed |
| 96 role checks | Test project | All passed |
| 328 checks of the app's own code: 149 from Step 1, 179 for bookings | Test project | All passed |
| 3 checks of the real scheduler | Test project | All passed |
| 97 checks of the booking screens, and the 83 of Step 1.3 again | Chrome, with the test project | All passed |
| Android and iOS bundles | This computer | Made without errors |

- **Not tested:** the app on a real phone. The browser cannot open the date picker of the phone, so a stand-in was used.
- **Small risk, a double booking:** if the app is closed after a lost answer, the id of the form is gone. The booking
  then appears in the list, but filling in the form again makes a second one.
- **Open:** a booking stays "pending" until the admin can confirm it (Step 3.2). Until then, every booking expires at its
  pickup time.

## Step 3. Admin area

### 3.1 Authenticator screens

- **Existing:** the database gives admin rights only after a code from an authenticator app. The login tests cover this
  locally and on the test project.
- **Missing:** screens to set up the app and enter the code, also in "Forgot Password".
- **Files:** change [auth.ts](../mobile/src/auth/auth.ts), [App.tsx](../mobile/App.tsx) and
  [VerifyPhoneScreen.tsx](../mobile/src/screens/VerifyPhoneScreen.tsx); new `screens/AuthenticatorScreen.tsx`
- **Depends on:** Step 1 and an authenticator app on the admin's phone.
- **Tests:** wrong code, new phone, removed admin.
- **Risks:** an admin who loses the phone has no access until the owner resets it in Supabase.

### 3.2 Bookings, customers and suppliers

- **Existing:** actions to confirm with a fare and to cancel. Admins may also block customers, approve suppliers and
  record payments. The admin panel of the new design shows a dashboard with sample data.
- **Missing:** real data in it, and the pages behind its menu.
- **Files:** change [AdminScreen.tsx](../mobile/src/screens/AdminScreen.tsx) and [App.tsx](../mobile/App.tsx); new
  `screens/admin/`, `api/admin.ts`
- **Depends on:** 3.1 and Step 2.
- **Tests:** customers, suppliers and drivers cannot open or use any of it, and a fare of 0 is refused.
- **Risks:** the design also shows "Settings", which is not in the roadmap, and "Reports", which belongs to Step 7.

### 3.3 Drivers and vehicles

- **Existing:** tables and rules. "Manage Drivers" and "Manage Vehicles" open only a popup.
- **Missing:** lists and forms, for suppliers (their own) and admins (all).
- **Files:** change [ProfileScreen.tsx](../mobile/src/screens/ProfileScreen.tsx); new `screens/DriversScreen.tsx`,
  `screens/VehiclesScreen.tsx`, `api/fleet.ts`
- **Depends on:** 3.2, because an admin must approve a supplier first.
- **Tests:** one supplier never sees another's drivers, and a number plate already in use is refused.
- **Risks:** licence numbers are personal data, so no other screen may show them.

## Step 4. Assignment and tracking

### 4.1 Assign and run a trip

- **Existing:** actions to assign, take back, choose driver and vehicle, start, complete, and accept a driver invite.
- **Missing:** the admin's assign screen, the supplier's "Booking Received" list, and the driver's screens.
- **Files:** change [MyBookingsScreen.tsx](../mobile/src/screens/MyBookingsScreen.tsx) and the screens from Steps 2 and
  3; new `api/trips.ts`
- **Depends on:** Step 3 and the decision on the fare.
- **Tests:** a whole trip with four test people. A supplier who loses a booking also loses access at once.
- **Risks:** the database has no field for what a supplier earns. If that differs from the fare, it needs a migration.

### 4.2 Tracking for the customer

- **Existing:** `trip_details` returns the driver, phone number and vehicle while a trip is assigned or running.
- **Missing:** the tracking screen with a call button, and live updates, which are off for every table.
- **Files:** the details screen from Step 2, plus a new migration and checks
- **Depends on:** 4.1 and the owner's approval of the migration.
- **Tests:** a change on one phone appears on another without refreshing, also after a lost connection.
- **Risks:** changing only the driver does not change the booking record, so the customer would not see it live without
  extra work.

## Step 5. Chat

### 5.1 Support chat and booking chat

- **Existing:** tables and rules for both. The screen shows sample chats, and messages stay on the phone.
- **Missing:** real chats and messages, live updates, sender names, an unread count and a message limit.
- **Files:** change [ChatScreen.tsx](../mobile/src/screens/ChatScreen.tsx) and
  [MyBookingsScreen.tsx](../mobile/src/screens/MyBookingsScreen.tsx); new `api/chat.ts`, a migration and checks
- **Depends on:** Step 4.
- **Tests:** an outsider cannot read a chat, a booking chat closes when the trip ends, and two phones work at once.
- **Risks:** the design shows people's photos, but the database has none. Suggestion: show initials.

## Step 6. Notifications

### 6.1 Booking and chat alerts

- **Existing:** tables for alerts and phones, and the action `register_push_token`.
- **Missing:** the server part that writes and sends alerts, the permission question, and the list behind the bell.
- **Files:** change [App.tsx](../mobile/App.tsx), [package.json](../mobile/package.json) and
  [app.json](../mobile/app.json); new `api/notifications.ts`, `screens/NotificationsScreen.tsx`,
  `supabase/functions/send-push/`, a migration and checks
- **Depends on:** the Firebase project, and the owner's approval for a function deployment and a new app build.
- **Tests:** on a real phone with a new build, because
  [Expo Go on Android cannot receive these alerts](https://docs.expo.dev/versions/v54.0.0/sdk/notifications/).
- **Risks:** alerts show on the lock screen, so they must not contain phone numbers. They must stop after logout.

## Step 7. Reports and remaining menus

### 7.1 Stats and earnings

- **Existing:** fixed numbers on Market and in the admin panel, and a payments table.
- **Missing:** real numbers for each role, calculated in the database, also for the admin's chart.
- **Files:** change [MarketScreen.tsx](../mobile/src/screens/MarketScreen.tsx) and
  [AdminScreen.tsx](../mobile/src/screens/AdminScreen.tsx); new `api/reports.ts`, a migration and checks
- **Depends on:** Steps 3 and 4, and the decision on earnings.
- **Tests:** compare with test bookings added up by hand. Each role gets only its own numbers.
- **Risks:** "Monthly Earnings" makes no sense for a customer, who needs a different number there.

### 7.2 Menus and policy pages

- **Existing:** the About Us page. The items below open only a popup.
- **Missing:** Transactions, Payment Methods, Privacy Policy, Rules, Tutorials and Help.
- **Files:** change [ProfileScreen.tsx](../mobile/src/screens/ProfileScreen.tsx) and
  [MarketScreen.tsx](../mobile/src/screens/MarketScreen.tsx); new files in `screens/`
- **Depends on:** the owner's texts and UPI ID.
- **Tests:** every menu item opens a real page or is hidden.
- **Risks:** the privacy policy must match what the app really stores.

## Step 8. Release

### 8.1 Security and account deletion

- **Existing:** the security review of the database and login.
- **Missing:** a review of everything new, CAPTCHA, and the four open Auth settings on the real project.
- **Files:** change [config.jsonc](../supabase/config.jsonc) and [auth.ts](../mobile/src/auth/auth.ts); a new migration
  and checks
- **Depends on:** real SMS from Phase 2.
- **Tests:** all tests again. On the real project, only checks that leave nothing behind.
- **Risks:** [Google](https://support.google.com/googleplay/android-developer/answer/13327111) and
  [Apple](https://developer.apple.com/support/offering-account-deletion-in-your-app/) require account deletion in the
  app, and Google a web link for it. Both are built: [ACCOUNT-DELETION.md](ACCOUNT-DELETION.md). The pages must go online.

### 8.2 Builds and stores

- **Existing:** the Expo project, the signing key and the test APK.
- **Missing:** a store build, the store pages and an iPhone build.
- **Files:** change [app.json](../mobile/app.json) and [eas.json](../mobile/eas.json); new images in `mobile/assets/`
- **Depends on:** the store accounts and a paid Supabase plan.
- **Tests:** the new APK on several phones, with every role from sign-up to a finished trip.
- **Risks:** a new personal Play account first needs a
  [closed test with at least 12 testers for 14 days](https://support.google.com/googleplay/android-developer/answer/14151465).
