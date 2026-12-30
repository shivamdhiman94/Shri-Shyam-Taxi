# Phone test with Expo Go

For testing Steps 1 to 7 of [Phase 3](PHASE-3.md) on a real Android phone. The app uses the **test project** only.
Plan about two to three hours. T13 to T17 are Steps 3 to 7, T18 is [account deletion](ACCOUNT-DELETION.md).

## Setup

**Never run `supabase db push` for this test.** The project folder is linked to the real project.

1. **Expo Go for SDK 54.** The one from the Play Store is newer and refuses this project. If it is installed, uninstall
   it. On the phone, open <https://expo.dev/go?sdkVersion=54&platform=android&device=true> and install Expo Go 54. Android
   asks once to allow installing from the browser.
2. **Same Wi-Fi** for phone and computer. If the computer gets its internet from the phone's own hotspot, use another
   Wi-Fi, because the tests without internet would cut off the computer too.
3. **Start the app** on the computer, in the folder of the project:

   ```
   cd mobile
   npx expo start --clear
   ```

   The first lines must show `env: load .env.local .env`. **If `.env.local` is missing there, stop:** the app would use
   the real project.
4. **Scan the QR code** with Expo Go. The first start can take one or two minutes.
5. **Proof that it is the test project:** the made-up numbers below exist only there. If login with `6400000001` works,
   it is the test project.
6. **Second terminal** for the helper, which plays the admin:

   ```
   cd supabase/test-project
   npm run phone
   ```

   It lists the bookings. It stops if it would reach the real project.

| Person | Number | Use |
|---|---|---|
| Customer | 6400000001 | Most tests. Named "Test Customer" |
| Second customer | 6400000002 | Has no name yet |
| Blocked customer | 6400000003 | Login must fail |
| Supplier | 6400000011 | Menus |
| Driver | 6400000021 | Menus |
| Admin | 6400000091 | Menus |

There is no password. Each number has its own OTP in `supabase/test-project/.env`, and no SMS is sent. **Never put the OTPs
or that file in a screenshot or message.**

The names on the bar at the bottom are Home, Bookings, "+" (Book), Chat and Profile. "Market" below means Home, and "My
Bookings" means Bookings.

To start again from the beginning: `npm run test:roles` in the helper's folder. It deletes every booking of the test
project and makes the test people again. Log out on the phone first.

## How to report a failure

Copy this for each failure. Send the screenshot named in the test, for example `T03-B.png`.

```
Test: T03-B
Phone and Android version:
Person: Customer 6400000001
Booking ID (if any):
Time:
What I did last:
Expected:
What happened (exact text on the screen):
Happens again on a second try: yes / no
```

- If a red screen appears, photograph the first lines and also copy the red text from the first terminal.
- For moving problems such as jumping or flickering, make a short screen recording.
- **Stop testing and report at once** if you see: a booking of somebody else, two bookings from one posting, a real
  person's data, or a login with a real number that works.

## Order

A customer can have 5 open bookings, so the tests build on each other. Follow this order:
**T01, T02, T03, T05, T04-A, T08, T07, T04-B, T06, T11, T09, T10, T12, T13 to T18.**

Any future date is fine where no date is given. Unless named otherwise, the person is the customer 6400000001.

---

## T01 Login and menus by role

**T01-A Login**
- **Steps:** Enter 6400000001 and tap "Send OTP". Enter a wrong OTP. Then enter the right one.
- **Expected:** First "Login failed" with a reason. Then Home opens with the name "Test Customer" at the top.
- **Screenshot:** the error, and Market.
- **If it fails, report:** the exact text of the message.

**T01-B Stays logged in**
- **Steps:** Close Expo Go completely (swipe it away), open it and the project again.
- **Expected:** Market opens without a new login.
- **Screenshot:** the first screen after the restart.
- **If it fails, report:** whether the login screen, a spinner or an error appeared.

**T01-C Menus**
- **Steps:** Open Profile and scroll to the end. Log out. Repeat with supplier, driver and admin.
- **Expected:** All four see Personal Information, About Us, Privacy Policy, App Tutorials, Help & Support and Logout.
  All but the admin see Delete Account. In addition:

  | Role | Also sees |
  |---|---|
  | Customer | Payment Methods, Transactions, Become a verified supplier |
  | Supplier | Manage Drivers, Manage Vehicles, Payment Methods, Transactions |
  | Driver | nothing more |
  | Admin | Admin Panel |

- **Screenshot:** the whole menu of each role.
- **If it fails, report:** the role and the item that is missing or too much.

**T01-D Only customers book**
- **Steps:** As supplier, driver and admin, tap "+".
- **Expected:** "Only customers can create a booking." and no form.
- **Screenshot:** one for each role.
- **If it fails, report:** the role and what opened.

**T01-E Blocked person**
- **Steps:** Log out. Log in as 6400000003.
- **Expected:** "Login failed" with "This account is blocked. Please contact support: 8433062980".
- **Screenshot:** the message.
- **If it fails, report:** at once if the login works.

## T02 One Way booking

**T02-A Missing details**
- **Steps:** Tap "+", then "Post Booking" with an empty form. Fill in only what the message asks for and post again, until
  nothing is missing. Use Hatchback, Saharanpur, Delhi, tomorrow, 06:05 PM.
- **Expected:** One message at a time, in this order: vehicle, pickup, drop, date, time. Name and mobile number are filled
  in and locked. The keyboard does not open for them.
- **Screenshot:** two of the messages, and the filled form.
- **If it fails, report:** which field, and which message came instead.

**T02-B Posting**
- **Steps:** Enter "दो बैग" in Notes and tap "Post Booking".
- **Expected:** "Booking posted" with the ID, "Saharanpur to Delhi", "Tomorrow @ 06:05 PM" and "One Way, Hatchback". Then
  My Bookings shows it as Pending. The form is empty again.
- **Screenshot:** the message, and the card in the list.
- **If it fails, report:** the booking ID, if there was one.

**T02-C No name yet**
- **Steps:** Log in as 6400000002, fill in a booking and post it. Tap "Add Name", save a name, go back to "+".
- **Expected:** "Add your name" appears. After saving, the form still holds everything, and posting works.
- **Screenshot:** the message, and the form after coming back.
- **If it fails, report:** which details were lost.

## T03 Round Trip booking

**T03-A Return is needed**
- **Steps:** Choose Round Trip, Sedan, Agra, Jaipur and a pickup in 3 days at 10:00 AM. Post without a return. Then add a
  return date and post without a time.
- **Expected:** "Select Return Date", then "Select Return Time". Nothing is posted.
- **Screenshot:** both messages.
- **If it fails, report:** at once if a booking was posted.

**T03-B Return after the pickup**
- **Steps:** Choose the pickup day as return date, and 09:00 AM. Post. Then choose a return 2 days later and post.
- **Expected:** First "Check return time". Then "Booking posted" with "Round Trip, Sedan". The card shows a line
  "Return:".
- **Screenshot:** the first message, and the card.
- **If it fails, report:** all four dates and times.

**T03-C Back to One Way**
- **Steps:** Tap "+", choose Round Trip and a return date and time. Switch to One Way, then to Round Trip again.
- **Expected:** The return date and time are empty.
- **Screenshot:** the form after switching.
- **If it fails, report:** which value stayed.

## T04 All 8 vehicles

**T04-A Three more vehicles**
- **Steps:** Check that the list shows Hatchback, Sedan, Ertiga, SUV, INNOVA, INNOVA CRYSTA, FORCE Traveller and Bus. Tap
  each one. Then post one booking each with Ertiga, SUV and INNOVA.
- **Expected:** Only one vehicle is marked at a time. Each card shows the chosen vehicle. Now 5 bookings are open.
- **Screenshot:** the whole vehicle list, and the three cards.
- **If it fails, report:** the vehicle you chose and the one shown.

**T04-B The last three** (after T07)
- **Steps:** Post one booking each with INNOVA CRYSTA, FORCE Traveller and Bus.
- **Expected:** As in T04-A.
- **Screenshot:** the three cards.
- **If it fails, report:** as in T04-A.

## T05 Date and time picker

The computer could test this only with a stand-in, so look closely.

**T05-A Date**
- **Steps:** Tap "+", then "Select Date". Try to choose yesterday and a day more than a year ahead. Press Cancel. Open it
  again, choose today and press OK.
- **Expected:** The calendar of Android opens. Days outside the range cannot be chosen. Cancel changes nothing. The
  chosen date is shown completely, not cut off.
- **Screenshot:** the open calendar, and the field after it.
- **If it fails, report:** the date you tapped and the date shown.

**T05-B Time**
- **Steps:** Choose 12:00 AM, then 12:00 PM, then 11:59 PM.
- **Expected:** The clock shows AM and PM. The field shows exactly what you chose.
- **Screenshot:** the open clock, and the field for 12:00 AM.
- **If it fails, report:** chosen time, shown time and the time zone of the phone.

**T05-C Time that has passed**
- **Steps:** Choose today and a time one hour ago. Fill in the rest and post.
- **Expected:** "Pickup time has passed". Nothing is posted.
- **Screenshot:** the message.
- **If it fails, report:** at once if it was posted.

**T05-D Another time zone** (optional)
- **Steps:** In the phone's settings, choose the time zone of London. Open the app again and look at a booking. Set the
  time zone back afterwards.
- **Expected:** The booking shows the same Indian time as before.
- **Screenshot:** the card before and after.
- **If it fails, report:** both times.

## T06 List, details and filters

Before it, run `npm run phone fill` in the helper. It adds 25 cancelled bookings named "Long list".

**T06-A Long list**
- **Steps:** Open My Bookings, scroll to the end and tap "Load More", until the button is gone.
- **Expected:** The newest is at the top. 20 more appear each time. No ID appears twice. Scrolling is smooth.
- **Screenshot:** the button, and the end of the list.
- **If it fails, report:** the IDs that are missing or appear twice.

**T06-B Details**
- **Steps:** Scroll down, tap a card, then the arrow at the top. Open one again and press the Back button of the phone.
- **Expected:** Details show places, times, trip, vehicle, notes, name, number and the status history. Both ways back lead
  to the same place in the list.
- **Screenshot:** the details of the Round Trip booking.
- **If it fails, report:** the ID and what is missing, or where the list jumped to.

**T06-C Quick choices**
- **Steps:** Tap Pending, Upcoming, Past, Cancelled and All. Swipe the row sideways.
- **Expected:** Pending shows only pending ones. Upcoming is empty until T11. Past shows completed and expired ones.
- **Screenshot:** one for each choice.
- **If it fails, report:** the choice and the ID that does not belong there.

**T06-D Search and filter together**
- **Steps:** Search for a whole booking ID, then "long", then "xyz". Tap "Show All Bookings". Tap the filter button, choose
  Cancelled, One Way and a "From" and "To" date, then "Show Bookings". Search for "long" again. Clear all.
- **Expected:** Only bookings that fit everything appear. "xyz" gives "No booking found." The filter button is orange while
  a filter is on.
- **Screenshot:** the filled filter, and its result.
- **If it fails, report:** search text, filters and the ID that is wrong.

## T07 Cancelling

**T07-A A reason is needed**
- **Steps:** Open a pending booking and tap "Cancel Booking". Tap the button without a reason, then with only spaces.
- **Expected:** "Enter reason" both times. The status stays Pending.
- **Screenshot:** the message.
- **If it fails, report:** at once if it was cancelled.

**T07-B Asking first**
- **Steps:** Enter "Plan changed", tap "Cancel Booking", then "Keep Booking".
- **Expected:** The app asks before it cancels. After "Keep Booking" nothing has changed.
- **Screenshot:** the question.
- **If it fails, report:** the status afterwards.

**T07-C Cancelling three**
- **Steps:** Cancel this booking and two more, each with a reason.
- **Expected:** "Booking cancelled". The status is Cancelled, the history shows the reason, and the cancel button is gone.
- **Screenshot:** the details afterwards.
- **If it fails, report:** the ID and the message.

## T08 At most 5 open bookings

- **Steps:** With 5 open bookings (after T04-A), fill in a sixth with INNOVA CRYSTA and post it. If fewer are open, post
  more first.
- **Expected:** "Not posted" with "You already have 5 open bookings. You can book again when one of them is completed or
  cancelled." The form keeps everything. After T07-C, the same form can be posted.
- **Screenshot:** the message, and the form behind it.
- **If it fails, report:** the output of `npm run phone`, which lists what is open.

## T09 No double booking

Cancel bookings first, so that at most 3 are open.

**T09-A Fast taps**
- **Steps:** Fill in a booking with the note "Fast". Tap "Post Booking" as fast as you can, five times.
- **Expected:** The button shows "Posting...". One message, one ID, one new booking.
- **Screenshot:** My Bookings and the output of `npm run phone`.
- **If it fails, report:** at once, with all IDs.

**T09-B Leaving while it posts**
- **Steps:** Post a booking and tap Chat in the same second.
- **Expected:** The message still comes, with one ID. My Bookings opens.
- **Screenshot:** the message.
- **If it fails, report:** the IDs in the list.

## T10 Bad internet

Switch off **both** Wi-Fi and mobile data, for example with flight mode. Expo may show that it lost the computer. That is
normal. Do not reload the app while offline.

**T10-A Posting without internet**
- **Steps:** Fill in a booking, switch off the internet, post. Switch it on, wait 10 seconds and post again.
- **Expected:** "Not posted" with "Could not reach the server...". The form keeps everything. The second try gives one
  booking.
- **Screenshot:** the message, and the list.
- **If it fails, report:** the IDs, and what the form had lost.

**T10-B Internet lost while posting**
- **Steps:** Tap "Post Booking" and switch on flight mode at the same moment. Go online and post the same form again. Repeat
  this three times, with room for new bookings.
- **Expected:** Each form gives exactly one booking, even when the first try had arrived.
- **Screenshot:** the output of `npm run phone` after each round.
- **If it fails, report:** at once, with both IDs.

**T10-C List without internet**
- **Steps:** Switch off the internet and go from Market to My Bookings and back. Wait up to 15 seconds. Go online and tap
  "Try again".
- **Expected:** A message with "Try again" appears and the bookings already loaded stay. It never says "No bookings yet".
- **Screenshot:** the message.
- **If it fails, report:** how long you waited and what the screen showed.

**T10-D Cancelling without internet**
- **Steps:** Enter a reason, switch off the internet and confirm. Go online and confirm again.
- **Expected:** "Not cancelled" and the reason stays. The second try cancels it once.
- **Screenshot:** the message, and the status history.
- **If it fails, report:** the ID and the history.

## T11 Recent Bookings and Assigned Driver

The helper plays the admin here. T13 does the same in the app. Replace `ID` with the number of a pending booking. If a
page does not change by itself, switch to another tab and back.

**T11-A Recent Bookings**
- **Steps:** Open Market. Tap a card, go back, tap "View All".
- **Expected:** The three newest own bookings, no samples. The card opens the details. "View All" opens My Bookings.
- **Screenshot:** Market.
- **If it fails, report:** the IDs in My Bookings and what Market showed.

**T11-B Confirmed**
- **Steps:** `npm run phone confirm ID`
- **Expected:** Confirmed, fare ₹4,000 and "Driver not assigned yet". It appears under Upcoming.
- **Screenshot:** the card on Market or in My Bookings.
- **If it fails, report:** the output of the command and the card.

**T11-C Driver assigned**
- **Steps:** `npm run phone assign ID`
- **Expected:** "Assigned Driver" with "Test Driver • TS01AA0001" in both lists and in the details. The
  details also show the number of the driver until the trip ends.
- **Screenshot:** the card and the details.
- **If it fails, report:** the ID and what was shown.

**T11-D Trip**
- **Steps:** `npm run phone start ID`, look at it, then `npm run phone complete ID`.
- **Expected:** On Trip: the driver is shown and there is no cancel button. Completed: no driver, and it is under Past.
  The history shows every step.
- **Screenshot:** the details at both steps.
- **If it fails, report:** the ID and the step.

**T11-E Somebody else**
- **Steps:** Log in as 6400000002 while a booking of the first customer is assigned.
- **Expected:** No booking and no driver of the first customer anywhere, also not when searching for its ID.
- **Screenshot:** Market, and the search.
- **If it fails, report:** at once.

**T11-F Expiry** (optional)
- **Steps:** Post a booking with a pickup 3 minutes from now. Wait 9 minutes, then open My Bookings again.
- **Expected:** Expired, with "Not confirmed before the pickup time" in the history.
- **Screenshot:** the details.
- **If it fails, report:** the ID and the pickup time.

## T12 Back button, keyboard and layout

**T12-A Back button**
- **Steps:** Press Back on: Create Booking half filled in, My Bookings, Booking Details, the open filter, the open
  calendar, Personal Information, and at last Market.
- **Expected:** The filter and the calendar only close. Details return to the list. The other pages return to Market or
  Profile. The half-filled form is still there. On Market, the app closes.
- **Screenshot:** a screen recording of the whole way.
- **If it fails, report:** the page and where Back led to.

**T12-B Keyboard**
- **Steps:** Type in Pickup Location, Drop Location, Notes, the search and the reason for cancelling. Type in Hindi once.
- **Expected:** The field stays visible above the keyboard, and the button below can be reached by scrolling.
- **Screenshot:** Notes and the reason, each with the open keyboard.
- **If it fails, report:** the field and the keyboard app.

**T12-C Layout**
- **Steps:** Look at every page once. In the phone's settings, choose the largest font size and look again. Set it back.
- **Expected:** Nothing is cut off, covered or behind the phone's own buttons. With a large font, everything can still be
  read and tapped.
- **Screenshot:** Market, My Bookings, Create Booking, Details and the filter, in both sizes.
- **If it fails, report:** the page, the font size and the size of the phone.

## T13 Admin panel

`npm run phone code` in the helper shows the 6-digit code of the test admin. It is new every 30 seconds.

**T13-A Code**
- **Steps:** Log in as 6400000091. Profile, Admin Panel. Enter 000000, then the code from the helper.
- **Expected:** The wrong code is refused. The right one opens the dashboard with real numbers.
- **Screenshot:** the refusal and the dashboard.
- **If it fails, report:** the message.

**T13-B Confirm and assign**
- **Steps:** Have a pending booking of the first customer. Open it under Bookings. Confirm without a fare, then with
  2500. Change the fare to 2600. Assign "Test Cabs" without a driver.
- **Expected:** A fare is needed. The status goes to Confirmed, then Assigned. The history shows both fares.
- **Screenshot:** the booking after each step.
- **If it fails, report:** the ID and the step.

**T13-C Everything else**
- **Steps:** Open Users, Drivers, Vehicles, Payments, Reports and Settings. Search for a number. Go back with the Back
  button each time.
- **Expected:** Real data on each page, nothing cut off, Back leads to the dashboard.
- **Screenshot:** each page.
- **If it fails, report:** the page.

## T14 Supplier and driver

Continue with the booking of T13-B. A second phone for the customer makes this easier.

**T14-A Supplier**
- **Steps:** Log in as 6400000011. My Bookings, Booking Received. Open the booking and choose driver and vehicle.
- **Expected:** Fare, customer name and number are shown. "Accept Trip" appears.
- **Screenshot:** the details.
- **If it fails, report:** the ID and the message.

**T14-B Driver**
- **Steps:** Log in as 6400000021. Accept Trip, On My Way, Arrived at Pickup, Start Trip, Complete Trip.
- **Expected:** One button at a time, each asks first. The customer sees each step with its time.
- **Screenshot:** the driver's and the customer's page.
- **If it fails, report:** the step.

**T14-C Live location** (before Complete Trip)
- **Steps:** Tap Share Location and allow it. Walk 100 metres with the app open. As the customer, tap Open Map.
- **Expected:** The app explains before Android asks. The customer sees when it was last updated, and the place is
  right. After Complete Trip, nobody sees it any more.
- **Screenshot:** both pages and the map.
- **If it fails, report:** both times, and whether the app was open.

## T15 Chat

- **Steps:** Between customer and driver of an assigned booking, send a text, a Hindi text and a photo. Switch off the
  internet, send one more, switch it on and tap it.
- **Expected:** Messages arrive by themselves. Two ticks show that it was read. The failed one arrives once.
- **Screenshot:** the chat on both sides.
- **If it fails, report:** the text and the time.

## T16 Notifications

- **Steps:** After T14, open the bell as the customer. Tap one. Switch off "Push for chat", leave the page and return.
- **Expected:** One entry for each step. It opens the booking. The switch stays off. The page says that this version gets
  no push notifications.
- **Screenshot:** the list.
- **If it fails, report:** the entry.

## T17 Payment and reports

- **Steps:** As admin, open the completed booking, record 1000 as Cash and 1600 as UPI with a reference. Open Reports,
  choose Today, and export CSV and PDF.
- **Expected:** UPI needs a reference. "Received, all" grows by 2,600. Android offers to share or save both files, and
  both open.
- **Screenshot:** the report, and both files.
- **If it fails, report:** the numbers you expected.

## T18 Delete account

Do this last. It empties the account of the second customer.

- **Steps:** Log in as 6400000002 and post a booking. Profile, Delete Account, Delete My Account. Then cancel the booking
  and try again. Log in with 6400000002 once more.
- **Expected:** The first try says that there is an open booking. The second shows "Account deleted" and the login page.
  The new account has no name and no bookings.
- **Screenshot:** the page Delete Account, and the empty profile.
- **If it fails, report:** the message.

---

## Cannot be tested this way

| What | Why | What it needs |
|---|---|---|
| A real SMS with the code | The test project sends none and accepts one fixed code for each test number | MSG91 account, DLT registration and the SMS function. Paused since Phase 2 |
| First login with a real number | Same reason. It can be tried with 6400000004 and its OTP from `.env` | Same |
| Push notifications | Expo Go on Android has not supported remote ones since SDK 53 | A [Firebase project](STEPS-3-7.md#2-push-notifications-on-android) and an own app build |
| Location while the app is closed | Expo Go does not support it | An own app build |
| Starting the app without internet | Expo Go loads the app from the computer | An own app build |
| App icon, own app name, start screen, speed of the finished app, installing over the old APK | Expo Go shows its own, and development mode is slower | An own app build |
| Two requests at exactly the same moment | Not possible by hand. Tested on the computer | Nothing |
| iPhone | Another picker and other keyboard | An iPhone with Expo Go for SDK 54 |
| The real project | On purpose. It does not have the booking protection yet | The [two migration files](BOOKING-MIGRATION.md), after approval |

## Result

| Test | Passed / failed / not done | Notes |
|---|---|---|
| T01 Login and menus | Partly | 30 Dec 2026: login works for customer, driver and admin. Menus, second start and the blocked person are open |
| T02 One Way | Partly | 30 Dec 2026: posting works (1000204). T02-A and T02-C are open |
| T03 Round Trip | | |
| T04 Vehicles | | |
| T05 Date and time picker | | |
| T06 List, details, filters | | |
| T07 Cancelling | | |
| T08 Limit of 5 | | |
| T09 No double booking | | |
| T10 Bad internet | | |
| T11 Recent Bookings and driver | | |
| T12 Back, keyboard, layout | | |
| T13 Admin panel | Partly | 30 Dec 2026: code, fare 2500 and assignment work. Change of fare and T13-C are open |
| T14 Supplier and driver | Partly | 30 Dec 2026: Accept Trip works. The next steps open 12 hours before the pickup |
| T15 Chat | Partly | 30 Dec 2026: the driver sent two texts. Reply, photo and no internet are open |
| T16 Notifications | | |
| T17 Payment and reports | | |
| T18 Delete account | | |

Phone, Android version and date:

## Afterwards

Log out on the phone and stop Expo with Ctrl+C. `npm run test:roles` cleans the test project. Delete
`mobile/.env.local` before making an APK on this computer, otherwise that app uses the test project.
