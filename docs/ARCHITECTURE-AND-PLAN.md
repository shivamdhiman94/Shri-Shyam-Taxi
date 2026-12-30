# Shri Shyam Taxi: architecture and full plan

29 December 2026. One page for the whole project: how the app is built, what is finished, and every step until it is in
the stores. Details of the finished steps are in [PHASE-3.md](PHASE-3.md) and [STEPS-3-7.md](STEPS-3-7.md).

## 1. Where the project stands

The screens, the database and the main features are built. The app is **not live**: real people cannot sign in yet.

| Part | State |
|---|---|
| Design and screens | Done |
| Database, access rules and actions | Done, 16 migrations. The test project has the first 15, the real one the first 8 |
| Login with mobile number and OTP, no password | Built. Real SMS is not connected |
| Bookings, admin panel, trips, chat, reports | Built, tested in a browser |
| Notifications | The list in the app works. Push to the phone is not set up |
| Test on a real phone | Not done |
| Account deletion, app icon, start screen | Built, tested on this computer |
| Privacy policy | A draft in the app. The owner has to check it |
| Play Store and App Store | Not started |

## 2. What the app does

One mobile app for four kinds of people. Each one sees only their own part.

| Role | What they do | How they get the role |
|---|---|---|
| Customer | Books a taxi, follows the trip, chats, cancels | Signs up with a mobile number |
| Supplier | Adds drivers and vehicles, receives bookings | Applies in the app, the admin approves |
| Driver | Accepts a trip, shares the location, starts and completes it | Accepts the invite of a supplier |
| Admin | Sets the fare, assigns bookings, manages people, payments and reports | Added by the owner, with a code from an authenticator app |

### The life of a booking

```mermaid
flowchart LR
  P[Pending] -->|Admin sets the fare| C[Confirmed]
  C -->|Admin assigns a supplier| A[Assigned]
  A -->|Driver starts| T[On trip]
  T -->|Driver completes| D[Completed]
  P -->|Pickup time has passed| E[Expired]
  P & C & A -->|Customer or admin| X[Cancelled]
```

An admin can also cancel a trip that is already running.

## 3. Architecture

```mermaid
flowchart TB
  App["Mobile app<br/>Expo, React Native, TypeScript"]
  subgraph Supabase
    Auth["Auth<br/>login, OTP, sessions"]
    DB["PostgreSQL<br/>data, access rules, actions"]
    Live["Realtime<br/>live updates"]
    Files["Storage<br/>chat images, driver photos"]
    Sms["Function send-sms"]
    Push["Function send-push"]
  end
  App --> Auth
  App --> DB
  App --> Files
  Live --> App
  DB --> Live
  Auth --> Sms --> MSG91["MSG91<br/>SMS"]
  DB --> Push --> Expo["Expo push service"] --> Phone["FCM on Android<br/>APNs on iPhone"]
```

| Layer | Technology | Job |
|---|---|---|
| App | Expo SDK 54, React Native, TypeScript | One code for Android and iPhone |
| Login | Supabase Auth | OTPs, sessions, second step for admins |
| Data | Supabase PostgreSQL, region Mumbai | Everything that is stored, and who may see it |
| SMS | MSG91 with an approved DLT template | Delivers the OTP |
| Push | Expo push service, Firebase, Apple | Alerts when the app is closed |
| Builds | Expo EAS | Makes the files for the stores |

**The most important rule: the database decides, not the app.** The app only shows screens. Every booking, fare and
status change is checked in the database, so a changed app cannot cheat. There is no separate server to run.

There is no admin website. The admin panel is inside the app, and the `admin/` folder is an old prototype.

### Folders

```
mobile/                     The app
  App.tsx                   Start, login state, moving between pages
  src/screens/              One file for each page, admin pages in screens/admin/
  src/components/           Parts used by several pages
  src/api/                  Every request to the server
  src/auth/                 Login, OTP, saved session
  src/data/                 Booking rules, loading, push, reports
  src/theme/                Colours and styles
supabase/                   The server side
  migrations/               Tables, access rules and actions, in order
  functions/                send-sms and send-push
  tests/, local-test/       Database tests on this computer
  test-project/             Tests on the second Supabase project
  undo/                     Takes Steps 3 to 7 back
docs/                       Plans, guides and reviews
```

A new feature goes the same way each time: migration and tests, then `src/api/`, then the screen.

### Data

| Group | Tables |
|---|---|
| People | `profiles`, `customers`, `suppliers`, `private.admins` |
| Fleet | `vehicle_types`, `vehicles`, `drivers` |
| Bookings | `bookings`, `booking_assignments`, `booking_status_history`, `trip_locations`, `payments` |
| Chat | `conversations`, `messages`, `conversation_reads` |
| Alerts | `notifications`, `notification_settings`, `push_tokens`, `private.push_jobs` |
| Control | `admin_activity`, `private.otp_messages`, `private.booking_expiry_runs` |

### Three places, never mixed

| Place | Data | Used for |
|---|---|---|
| This computer | Temporary, thrown away | Trying things and database tests |
| Test project `shri-shyam-taxi-test` | Made-up people | Phone tests |
| Real project `shri-shyam-taxi` | Real people | The live app only |

## 4. The full plan, from start to end

| Phase | Result | State |
|---|---|---|
| 1. Design | All screens with sample data | Done |
| 2. Database and login | Tables, access rules, login, OTP code | Built. Real SMS is open: Phase 5 |
| 3. Features | Bookings, admin, trips, chat, alerts, reports | Built. Push is open: Phase 7 |
| **4. Phone test** | The app works on a real phone | **Next** |
| 5. Real SMS | Anyone can log in with their own number | Open |
| 6. Go live on the real project | Real database is complete, first admin exists | Open |
| 7. Push notifications | Alerts arrive when the app is closed | Open |
| 8. Finish for the stores | Everything the stores require | Open |
| 9. Android release | In the Play Store | Open |
| 10. iPhone release | In the App Store | Open |
| 11. After the launch | Support, then new features | Open |

Phases 4, 5 and 8 can run at the same time. Phase 6 needs 5. Phase 7 can start on the test project at any time.
**Start the DLT registration and the store accounts now**, because other companies have to approve them.

### Phase 4. Phone test

1. Put `mobile/.env.local` and `supabase/test-project/.env` on this computer. They are not in Git.
2. Install Expo Go for SDK 54 on an Android phone.
3. Do tests T01 to T18 in [PHONE-TEST.md](PHONE-TEST.md) and write down every failure.
4. Correct the failures and repeat those tests.

**Finished when:** one booking goes from posting to completed on real phones, with all four roles.

### Phase 5. Real SMS

1. Owner: DLT registration, sender name and OTP template, then an MSG91 account.
2. Save the keys as secrets in Supabase. Never in Git or in a chat.
3. Deploy `send-sms`, turn on the SMS hook, then phone sign-in ([steps](OTP-LOGIN.md#remaining-steps)).
4. Send one real OTP to an own phone.
5. Add a CAPTCHA to the login, so that nobody can waste paid SMS.

**Finished when:** a new number gets its OTP and can sign in, and the limits per number work.

### Phase 6. Go live on the real project

This changes the real database, so it needs the owner's separate approval.

1. Move to a paid Supabase plan. The free one has no backups and pauses when it is not used.
2. Make a backup and check that it can be opened.
3. Apply the 8 missing migrations, as described in [STEPS-3-7.md](STEPS-3-7.md#apply-and-undo).
4. Check the login settings against `supabase/config.jsonc`.
5. Set up the first admin with an authenticator app.

**Finished when:** the read-only checks pass and the first admin can open the admin panel.

### Phase 7. Push notifications

1. Owner: make a Firebase project for `in.shrishyam.taxi`.
2. Upload the key to Expo, deploy `send-push` and make the webhook
   ([steps](STEPS-3-7.md#2-push-notifications-on-android)).
3. Make a new app build. Expo Go on Android cannot receive push.
4. Test alerts and the driver's location with the app closed.

**Finished when:** a locked phone shows an alert for a new assignment and a chat message, and none after logout.

### Phase 8. Finish for the stores

| Task | Why |
|---|---|
| Account deletion in the app, and a web link for it | Built ([details](ACCOUNT-DELETION.md)). The two pages in `website/` must go online |
| Privacy policy | Draft written. The owner checks it and adds the legal name and address |
| Build or hide unfinished items | My Network, Offers & Contest, Language, Car Insurance and the Google and Apple login are hidden until they are built |
| UPI ID on the page Payment Methods | Customers must know where to pay |
| App icon and start picture | Done. The Toyota mark on the car picture still has to go |
| Second security review | The first one is older than Steps 3 to 7 |
| Update the main README | It still says there is no backend |

**Finished when:** every button opens something real, and the security review has no open problem.

### Phase 9. Android release

1. Owner: Play Console account.
2. Make the store build, and check that `mobile/.env.local` is not on that computer.
3. Fill in the store page, the data safety form and the pictures.
4. Closed test. A new personal account needs at least 12 testers for 14 days.
5. Correct what they find, then publish.

### Phase 10. iPhone release

1. Owner: paid Apple Developer account.
2. Make the first iPhone build. None has ever been made, so expect corrections.
3. Test the date picker, keyboard, location and push on an iPhone.
4. TestFlight, then the App Store review.

### Phase 11. After the launch

- **First:** error reports from the app, a regular check of backups and SMS costs, and answers to support chats.
- **Later, if the business needs it:** online payment, map inside the app, fare calculation, commission and supplier
  payouts, ratings, Hindi.

## 5. What the owner has to decide or provide

| What | Needed for |
|---|---|
| DLT registration and MSG91 account | Phase 5 |
| Approval for the real database, and a paid Supabase plan | Phase 6 |
| Who is the first admin | Phase 6 |
| Firebase project | Phase 7 |
| Privacy policy and UPI ID | Phase 8 |
| Build or hide each unfinished item | Phase 8 |
| What a supplier earns. The app shows only the fare and knows no commission | Before suppliers use it |
| Play Console and Apple Developer accounts | Phases 9 and 10 |

## 6. Biggest risks

| Risk | What to do |
|---|---|
| DLT or store approval takes long | Start now, next to the other work |
| A database command reaches the real project by mistake | Try it on the test project first, and use `--dry-run` before every change |
| Problems that a browser does not show | Finish Phase 4 before any release work |
| The admin loses the phone with the authenticator app | Have a second admin, and keep the reset steps ready |
| Money is recorded wrongly. Nothing checks UPI payments with a bank | The admin compares them with the bank account regularly |

## 7. Rules for every step

1. The owner approves it before it starts.
2. It goes to the test project first.
3. All tests pass, and new rules get new tests.
4. An applied migration is never edited. A correction is a new file.
5. No password, key or OTP goes into Git, a screenshot or a chat.
