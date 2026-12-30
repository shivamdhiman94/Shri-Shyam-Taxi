# Steps 3 to 7: admin, trips, tracking, chat, notifications, reports

Written for the owner and for developers. Works together with [PHASE-3.md](PHASE-3.md), which holds the rules, and
[BOOKING-MIGRATION.md](BOOKING-MIGRATION.md), which covers the two migrations before these.

## What was there, and what was missing

| Area | Already in the database | Missing |
|---|---|---|
| Admin | Second step (`aal2`), confirm, assign, cancel, payments | In-app code entry, session limit, activity log, rules for changing a fare |
| Trips | Assign, crew, start, complete | Accepted / arriving / arrived, conflicts, availability, location |
| Chat | One group chat for a booking, one support chat | A chat for each pair, images, read marks, live updates |
| Notifications | Two empty tables, `register_push_token` | Everything that writes or sends one |
| Reports | Bookings, history and payments | Every number, export |

## Order and dependencies

| # | Migration | Needs | App parts that need it |
|---|---|---|---|
| 1 | `20261229140000_admin_panel` | Steps 1 and 2 | Code screen, admin pages |
| 2 | `20261229150000_trips` | 1 | Drivers, vehicles, trips, tracking |
| 3 | `20261229160000_chat` | 2: who is on a booking | Chat |
| 4 | `20261229170000_notifications` | 1 to 3: the events | Notifications, `send-push` |
| 5 | `20261229180000_reports` | 1 and 2 | Dashboards, reports, export |

No existing table is replaced and no row is deleted. New columns have a default or may be empty.

## Decisions

- **Trip steps are not booking statuses.** "Accepted", "arriving" and "arrived" are times on the assignment. The
  booking stays "assigned" until the trip starts, so every existing rule for statuses still holds.
- **Conflicts:** a one way trip keeps its driver and vehicle busy for 6 hours from the pickup, a round trip until the
  return. The 6 hours are an assumption and stand in one place: `private.busy_until`.
- **Only the latest position is stored**, and it is deleted when the trip ends or moves to someone else.
- **Each chat has two sides.** The former group chat of a booking stays readable for admins only.
- **Push goes through Expo's push service**, which passes it to FCM (Android) and APNs (iPhone). The Firebase key is
  then stored at Expo and never in this project.
- **A fare is not income.** Reports show fares, and separately what was recorded as received.

## Where things stand

| Place | Migrations of Steps 3 to 7 | `send-push` | App |
|---|---|---|---|
| Test project | Applied | Not deployed | Tested in a browser and against the real API |
| Real project | **Not applied**, and the two booking migrations before them neither | Not deployed | Must not be used with this version yet |

## Apply and undo

**Test project:** `npm run setup` in `supabase/test-project`. It deletes nothing and is already done.

**Real project, only after the owner's separate approval.** The project folder is linked to it, so
`supabase db push --remote` in this folder changes real data at once.

1. Make a backup and check that it can be opened.
2. Run `supabase db push --remote --dry-run`. It must list eight files: the two of
   [BOOKING-MIGRATION.md](BOOKING-MIGRATION.md), the five above and [account deletion](ACCOUNT-DELETION.md).
3. Apply them, then run the read-only checks from that document.
4. Only then give people an app with these steps. The app without the migrations shows errors on the new pages.

**Undo:** [steps-3-7.sql](../supabase/undo/steps-3-7.sql) takes back all five together. Run
`account-deletion.sql` in the same folder first. It keeps bookings, people,
payments and support chats. It deletes what only the new features know: the other chats, trip steps, positions, the
activity log and notification settings. It was tested on this computer.

## Setup by the owner

**Never send a password, key or key file in a chat.** Each line names the only place where it belongs.

### 1. First admin and authenticator app

The guide is "Make someone an admin" in [supabase/README.md](../supabase/README.md). Two things in it are out of date:
the code screens exist now, so step 3 works like this:

1. After step 2 of that guide, the person logs out and in again. Profile then shows "Authenticator App".
2. They install Google Authenticator or a similar app, tap "Authenticator App" and follow the page.
3. The owner continues with step 4 in the SQL editor of the Supabase dashboard.

Phone sign-in must be on for this, so on the real project it waits for real SMS (Phase 2). The support number
8433062980 gives nobody admin rights. **A lost phone:** see the end of the same guide.

### 2. Push notifications on Android

1. Make a project at <https://console.firebase.google.com> and add an Android app with the package `in.shrishyam.taxi`.
2. Download `google-services.json` and save it as `mobile/google-services.json`. Then add
   `"googleServicesFile": "./google-services.json"` under `android` in `mobile/app.json`.
3. In Firebase under Project settings > Service accounts, generate a new private key. **This file is secret.** Upload it
   at <https://expo.dev> under the project's Credentials > Android > FCM V1 service account key, then delete the
   download. It never goes into this folder or into Git.
4. Make a new app build. Expo Go on Android cannot receive push notifications.

### 3. The function that sends them

Try it on the test project first. Each step needs the owner's approval.

1. Make a long random text and save it as the secret `SEND_PUSH_SECRET` in the Supabase dashboard under
   Edge Functions > Secrets. If "Enhanced security for push notifications" is on at Expo, also save `EXPO_ACCESS_TOKEN`.
2. Deploy the function `send-push`.
3. Under Database > Webhooks, make a webhook for the table `notifications`, event Insert only, that calls the function
   with POST and the header `x-push-secret` holding the same text.

Without these steps everything still arrives on the page behind the bell.

### 4. iPhone

A paid Apple Developer account. EAS then creates the key for Apple's push service (APNs) and stores it at Expo. An iPhone
build has never been made.

### 5. Texts and decisions

- UPI ID for the page "Payment Methods"
- Privacy policy: a draft is in the app. What to check is in [ACCOUNT-DELETION.md](ACCOUNT-DELETION.md#pages-for-the-stores)
- What My Network, Offers & Contest, Language and Car Insurance should do. They are hidden until then

## Limits

- **Live location in Expo Go** works only while the driver keeps the app open, and the app says so. An own build is
  meant to share it in the background too, with a permanent notice on Android. That was not tested on a phone.
- **No map inside the app.** "Open Map" opens the last position in the phone's map app. An embedded map needs a Google
  Maps key, which costs money above a free amount.
- **Earnings** are the fares of completed trips and what was recorded as paid. The app knows no commission.
- **Payments are recorded by an admin.** Nothing checks with a bank whether UPI money arrived.
- **A PDF has the totals, a CSV the bookings.** Neither contains names or phone numbers of customers.
- **The activity log is never cleaned up.** Images in chats stay after a trip ends.
- **Suppliers and drivers see a completed booking and its fare** in their history, without the customer's number.

## Tests

| Where | What | How |
|---|---|---|
| This computer | Database rules | `npm test` in `supabase/local-test` |
| This computer | These migrations on filled tables, and the undo file | `npm run test:steps` there |
| This computer | Sign-in and authenticator codes | `npm test` in `supabase/local-test/login` |
| Test project | Everything through the real API | [Its README](../supabase/test-project/README.md) |
| Phone | Look, keyboard, pickers, location | [PHONE-TEST.md](PHONE-TEST.md) |

Not tested anywhere yet: a push notification that really arrives, location in the background, and any of this on a
real phone.
