# Database

> The marketplace of 30 December 2026 changed roles and actions. The tables below have the present rules; what is tested
> on a real project is older. See [MARKETPLACE.md](../docs/MARKETPLACE.md).

The database for the Shri Shyam Taxi app, made for Supabase (PostgreSQL 17).

**Status on 28 December 2026**

- **Migrations:** all 8 are applied to the Supabase project `shri-shyam-taxi` (Mumbai). What was applied is identical to
  the files here. Do not edit those files any more.
- **Records:** the project has 16 tables. Only `vehicle_types` is filled, with the 8 vehicle types. There are no
  accounts.
- **Login:** not in use yet. On the project an OTP is valid for 2 minutes, and a new one can be requested after 30
  seconds. Email sign-in is off and stays off. Phone sign-in and the SMS hook are off too, and the `send-sms` function
  is not deployed, so nobody can sign in.
- **Tested on the project:** only the database. 575 checks passed, 0 failed, and 162 access attempts with only the
  app's public key were all refused. Both ran at about 20:50. They were **not repeated** when the documents were updated
  later that evening.
- **Supabase's database checker on the project:** currently 0 errors, 0 warnings, 9 notes. Right after the migrations
  there were 26 notes. The database tests then used 17 of the 24 indexes listed as unused.
- **Tested only locally:** the 44 login tests and the 34 admin second-step (MFA) tests, all passed. MSG91 was simulated,
  so no SMS was sent. The 575 database checks passed locally too.
- **Not tested:** real SMS delivery through MSG91, login on the project, and the app on a phone connected to it.

The [security review](../docs/SECURITY-REVIEW.md) has the results. [Login and OTP](../docs/OTP-LOGIN.md) explains how
people sign in, and lists the [remaining steps](../docs/OTP-LOGIN.md#remaining-steps).

- `migrations/` creates the tables, access rules and actions. The files run in order.
- `tests/` proves that people cannot see or change what is not theirs.
- `local-test/` runs those tests.

## Run the tests

```bash
cd supabase/local-test
npm install
npm test            # a line for each test file
npm test -- --all   # also the name of every check
```

This starts a temporary PostgreSQL server on your computer, applies every migration, runs every
test and deletes the server again. It cannot reach a real project. Docker is not needed.

## Roles

There is no "role" field that someone could change. The role follows from these records:

| Role | When |
|---|---|
| Customer | Everyone whose phone number was verified by OTP |
| Driver | An admin approved their licence and car papers |
| Admin | They are on the private admin list together with their own authenticator app, and passed the second sign-in step with a code from it |

Blocking someone ends their access at once. It does not affect admins, so one admin cannot lock out
another. The business support number has no special rights.

## Who can see and change what

| Table | Can see | Can add | Can change |
|---|---|---|---|
| `profiles` | The person, admin | Automatic, after the OTP | The person: own name. Admin: name, block, unblock |
| `customers` | The person, admin | Automatic, after the OTP | The person: own city. Admin: any |
| `suppliers` (account of a driver) | The driver, admin | Through `apply_as_driver` | Through `apply_as_driver` and `decide_driver` |
| `vehicle_types` | Everyone signed in | Admin | Admin |
| `drivers` | The driver, admin | Through `apply_as_driver` | Only through the actions below |
| `vehicles` | The driver, admin | Through `apply_as_driver` | Through `apply_as_driver` |
| `booking_offers` | Only through the actions below | Through `make_offer` | Only through the actions below |
| `complaints` | The person who wrote it, admin | Through `report_problem` | Through `decide_complaint` |
| `bookings` | The customer, the chosen driver, admin. Open ones: drivers through `open_bookings`, without name and number | A customer for themselves | Only through the actions below |
| `booking_assignments` | The chosen driver, admin | Only through the actions below | Only through the actions below |
| `booking_status_history` | Everyone who can see the booking | Automatic | Nobody |
| `payments` | The customer, admin | Server only | Nobody |
| `notifications` | The person they are for | Server only | The person: mark as read |
| `push_tokens` | The person | Through `register_push_token` | The person can remove their own |
| `conversations`, `messages` | Everyone who can see the booking. Support chat: the person, admin | The same people, as themselves | Nobody |

- People who are not signed in can see and do nothing.
- Nothing can be deleted from the app, except the person's own notification tokens and their own account
  ([how](../docs/ACCOUNT-DELETION.md)).
- A driver who gives a trip back loses access at once.
- A booking chat closes for new messages when the trip ends. Support chat stays open.
- The reason given for a cancellation or change can be read by everyone on the booking.

## Actions

| Action | Who | What it does |
|---|---|---|
| `apply_as_driver` | Everyone except admins | Sends licence and car for checking, also after a change |
| `decide_driver` | Admin, with a new code | Approves, rejects or suspends a driver |
| `open_bookings` | Approved driver | The open bookings for their type of car |
| `make_offer`, `withdraw_offer` | Approved driver | Offers, changes or takes back a price |
| `booking_offers`, `choose_offer` | Customer of the booking | Compares the offers and chooses one: pending to assigned |
| `give_back_trip` | Chosen driver, before the start | Assigned to pending |
| `advance_trip`, `start_trip`, `end_trip` | Chosen driver | On the way, arrived, on trip, payment due |
| `record_online_payment` | Server only | Payment due to completed, with the platform fee |
| `pay_test` | Customer, only where `test_payments` is on | The same without money |
| `report_problem` | Customer or driver of a trip | Writes to the office about the other person |
| `admin_complaints`, `decide_complaint` | Admin | Closes a complaint, warns or blocks |
| `cancel_booking` | Customer until the trip starts, admin until it is completed | To cancelled |
| `trip_details` | Everyone who can see the booking | Names, vehicle and amount due. Customer name and phone numbers show only while assigned or on trip (always for admins) |
| `register_push_token` | Everyone signed in | Sends notifications to this phone |
| `delete_my_account` | Everyone signed in, except admins | Deletes the person's data and login. Bookings and payments stay without the person |
| `my_role` | Everyone signed in | Tells the app which screens to show |

## Make someone an admin

**Not possible yet:** phone sign-in is off, and the app has no screen for step 3
([what has to be built](../docs/OTP-LOGIN.md#7-admin-mfa-screens-in-the-app)). These steps were tested only locally.

Only the project owner can do this, in the SQL editor of the Supabase dashboard. Every admin is tied to
one authenticator app, so the app is set up first. Otherwise, whoever got hold of the admin's phone number
could set up their own.

1. The person signs up in the app like any customer.
2. Give the account a label address. Supabase cannot register an authenticator app for an account without
   an email address ([bug 2872](https://github.com/supabase/auth/issues/2872)). Nobody can receive mail at
   this address or sign in with it.

   ```sql
   update auth.users set email = phone || '@admin.invalid'
   where phone = '91XXXXXXXXXX' and email is null;
   ```

3. The person sets up their authenticator app and enters a code from it. (This screen is not built yet.)
4. Ask the person whether that was them. Then add them. This must return one row:

   ```sql
   insert into private.admins (profile_id, authenticator_id)
   select p.id, f.id
   from public.profiles p
   join auth.mfa_factors f on f.user_id = p.id and f.factor_type = 'totp' and f.status = 'verified'
   where p.phone = '+91XXXXXXXXXX'
   returning profile_id;
   ```

**To remove an admin**, delete their row from `private.admins`. Do this at once if they lose their phone or
SIM card.

**For a new phone**, open the person under Authentication > Users and choose "Remove MFA factors". That also
takes them off the admin list. Then repeat steps 3 and 4.

## Apply to a Supabase project

For `shri-shyam-taxi`, steps 1 to 6 were done on 28 December 2026. Step 7 is still open. For that project, follow the
[remaining steps](../docs/OTP-LOGIN.md#remaining-steps) instead.

For another project, only after the owner has approved it. With the Supabase CLI, version 3:

1. Create the project in the region South Asia (Mumbai). Under "Data access", keep "Enable Data API" on and the other
   two options off. The migrations turn on RLS and give access themselves. With "Enable RLS on new tables
   automatically" on, they also work, but Supabase adds a function of its own and 5 of the tests report it.
2. If the SMS hook is set to `true` in `config.jsonc`, first set `SEND_SMS_HOOK_URI`
   (`https://<project-ref>.supabase.co/functions/v1/send-sms`) and `SEND_SMS_HOOK_SECRET` in the terminal. The CLI stops
   without them.
3. `supabase link <project-ref>`, then `supabase db push --remote --dry-run`. This only lists the migrations.
4. `supabase db push --remote` applies them. Without `--remote` it means a database on this computer.
5. `supabase db advisors --remote --level info` runs Supabase's own checks. About our tables, expect only notes on
   unused indexes, and on the two private tables having no rules.
6. With only the publishable key, call the API and confirm that every table and action is refused.
7. Continue with the login settings in [functions/send-sms/README.md](functions/send-sms/README.md). What
   `shri-shyam-taxi` already has is in the
   [security review](../docs/SECURITY-REVIEW.md#real-project-auth-settings).

## When changing the database later

- Never edit a migration that has been applied. Add a new file.
- A new table is closed until the migration grants access and adds rules. The tests list every open
  table, column and action, so they fail until those lists are updated too.
- In the app, also filter by the person's own id, for example `customer_id`. The access rules protect
  the data either way, but with 50,000 bookings the filter cut the list from about 120 ms to 2 ms.
- A login that has bookings cannot be deleted in the dashboard, so records are not lost. To delete the person's data, use
  [ACCOUNT-DELETION.md](../docs/ACCOUNT-DELETION.md#when-someone-calls-instead). New columns with personal data must be
  added to `private.delete_my_account`.
