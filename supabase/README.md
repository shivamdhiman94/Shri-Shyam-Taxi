# Database

The database for the Shri Shyam Taxi app, made for Supabase (PostgreSQL 17).

**Status:** tested on one computer only. Nothing here has been applied to a Supabase project.

- `migrations/` creates the tables, access rules and actions. The 7 files run in order.
- `tests/` proves that people cannot see or change what is not theirs.
- `local-test/` runs those tests.

## Run the tests

```bash
cd supabase/local-test
npm install
npm test
```

This starts a temporary PostgreSQL server on your computer, applies every migration, runs every
test and deletes the server again. It cannot reach a real project. Docker is not needed.

## Roles

There is no "role" field that someone could change. The role follows from these records:

| Role | When |
|---|---|
| Customer | Everyone whose phone number was verified by OTP |
| Supplier | An admin approved their application |
| Driver | They accepted the invite of an approved supplier |
| Admin | They are on the private admin list, and passed the second sign-in step (authenticator app code) |

Blocking someone ends their access at once. It does not affect admins, so one admin cannot lock out
another. The business support number has no special rights.

## Who can see and change what

| Table | Can see | Can add | Can change |
|---|---|---|---|
| `profiles` | The person, admin | Automatic, after the OTP | The person: own name. Admin: name, block, unblock |
| `customers` | The person, admin | Automatic, after the OTP | The person: own city. Admin: any |
| `suppliers` | The supplier, admin | A customer applies, admin | The applicant until it is decided. Admin: any, and approves |
| `vehicle_types` | Everyone signed in | Admin | Admin |
| `drivers` | Their supplier, the driver, admin | Approved supplier, admin | Their supplier, admin |
| `vehicles` | Their supplier, admin | Approved supplier, admin | Their supplier, admin |
| `bookings` | The customer, the assigned supplier and driver, admin | A customer for themselves, admin | Admin: trip details and fare. Status: only through the actions below |
| `booking_assignments` | The assigned supplier and driver, admin | Only through the actions below | Only through the actions below |
| `booking_status_history` | Everyone who can see the booking | Automatic | Nobody |
| `payments` | The customer, admin | Admin | Admin can mark one refunded or void |
| `notifications` | The person they are for | Server only | The person: mark as read |
| `push_tokens` | The person | Through `register_push_token` | The person can remove their own |
| `conversations`, `messages` | Everyone who can see the booking. Support chat: the person, admin | The same people, as themselves | Nobody |

- People who are not signed in can see and do nothing.
- Nothing can be deleted from the app, except the person's own notification tokens.
- When a booking moves to another supplier, the old supplier and driver lose access at once. The new
  ones see the whole history and chat of that booking.
- A booking chat closes for new messages when the trip ends. Support chat stays open.
- The reason given for a cancellation or change can be read by everyone on the booking.

## Actions

| Action | Who | What it does |
|---|---|---|
| `confirm_booking` | Admin | Sets the fare: pending to confirmed |
| `assign_booking` | Admin | Gives the booking to a supplier, with or without a driver and vehicle: confirmed to assigned |
| `unassign_booking` | Admin | Takes it back: assigned to confirmed |
| `set_trip_crew` | Assigned supplier, admin | Chooses the driver and vehicle before the trip starts |
| `start_trip` | Assigned supplier or driver, admin | Needs a driver and vehicle: assigned to on trip |
| `complete_trip` | Assigned supplier or driver, admin | On trip to completed |
| `cancel_booking` | Customer until the trip starts, admin until it is completed | To cancelled |
| `trip_details` | Everyone who can see the booking | Names, vehicle and amount due. Customer name and phone numbers show only while assigned or on trip (always for admins) |
| `my_driver_invites`, `accept_driver_invite` | A customer whose verified number a supplier entered | Makes them that supplier's driver |
| `register_push_token` | Everyone signed in | Sends notifications to this phone |
| `my_role` | Everyone signed in | Tells the app which screens to show |

## Make someone an admin

Only the project owner can do this, in the SQL editor of the Supabase dashboard. The person must have
signed in to the app once.

```sql
insert into private.admins (profile_id)
select id from public.profiles where phone = '+91XXXXXXXXXX';
```

They then need to set up an authenticator app. That screen is not built yet. To remove an admin,
delete their row from `private.admins`.

## When changing the database later

- Never edit a migration that has been applied. Add a new file.
- A new table is closed until the migration grants access and adds rules. The tests list every open
  table, column and action, so they fail until those lists are updated too.
- In the app, also filter by the person's own id, for example `customer_id`. The access rules protect
  the data either way, but with 50,000 bookings the filter cut the list from about 120 ms to 2 ms.
- A login that has bookings cannot be deleted, so records are not lost. Block it instead.
