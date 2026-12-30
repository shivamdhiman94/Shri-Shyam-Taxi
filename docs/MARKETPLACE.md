# The marketplace: customers and drivers meet directly

30 December 2026. This replaces the former way of booking with suppliers, where an admin set the fare. Built and tested on
this computer. **Not applied to any Supabase project yet.**

## How it works

```mermaid
flowchart LR
  O[Open] -->|Customer chooses an offer| A[Driver chosen]
  A -->|Driver starts| T[On trip]
  T -->|Driver ends| P[Payment due]
  P -->|Customer pays in the app| D[Completed]
  A -->|Driver gives the trip back| O
  O -->|Pickup time has passed| E[Expired]
  O & A -->|Customer or admin| X[Cancelled]
```

1. A customer posts a booking. It has no price.
2. Approved drivers with that type of car get a message. Each one offers their own price.
3. The customer gets a message for each offer, compares the drivers and chooses one.
4. Only then do both see each other's name and number. They can call and chat.
5. The driver sets out, arrives, starts and ends the trip.
6. The customer pays in the app. Only then is the trip completed.
7. The platform keeps ₹40, the rest is for the driver. Nobody pays anything on top.

An admin can also cancel a trip that is running or waits for its payment.

## Who does what

| Person | Can |
|---|---|
| Customer | Book, choose a driver, pay, report the driver |
| Driver | Offer, change or take back a price, drive, give a trip back before it starts, report the customer |
| Admin | Check the licence and car papers of new drivers, suspend drivers, decide about complaints (close, warn, block), cancel a booking, see payments and reports |

An admin sets no price, chooses no driver and enters no payment.

## Rules worth knowing

- A driver works alone, with one car. Changing the car or the licence needs a new check by an admin.
- An offer is a whole number of rupees above the platform fee.
- A customer always gets the price they saw. If the driver changed it meanwhile, the app asks again.
- A driver who gave a trip back cannot offer for it again. The other drivers have to offer again.
- The person who was reported does not see who reported them.
- While someone is a driver, they cannot book with the same account.

## Settings

The table `private.settings` has one row. Only the owner changes it, in the SQL editor of the Supabase dashboard.

| Setting | Value | Meaning |
|---|---|---|
| `platform_fee` | 40 | Rupees for each paid trip. A trip keeps the fee it had when the driver was chosen |
| `test_payments` | off | On: customers can "pay" without money. **Never turn this on in the real project** |

## Payment: what is missing

The app has a test button only. While `test_payments` is off, the app says that online payment is not ready, and **a trip
cannot be completed**. So this must not go live before the real payment works:

1. The owner opens a company account at a payment provider that can split a payment between the platform and the driver.
2. A server function receives the message of the provider, checks its signature, and calls `record_online_payment`. The
   database checks the amount and accepts the same payment only once.
3. Drivers add their bank account at the provider, so that they get their share.
4. Refunds need a rule and a button.

Ask before the start: the provider about the fee for each payment, which can be more than ₹40 on a large fare; a chartered
accountant about GST; and the transport office about the licence for taxi platforms.

## Files

| Part | Where |
|---|---|
| Database | `20261230200000_marketplace_types.sql`, `20261230210000_driver_marketplace.sql` |
| Tests | `supabase/tests/20_marketplace_test.sql`, and `npm run test:market` for many people at the same moment |
| App | `mobile/src/api/market.ts`, `OpenBookingsScreen`, `OfferScreen`, `DriverAccountScreen`, `Offers`, `PayCard`, `ReportProblem`, `AdminDrivers`, `AdminComplaints` |

In the database the table `suppliers` is now the account of a driver, so that old records stay as they are.

## Applying it

Only with the owner's approval, and first to the test project.

1. It needs all 16 earlier migrations.
2. **Bookings that have a fare but are not completed are cancelled**, and all suppliers and drivers have to apply again.
3. There is no undo file. Make a backup first.
4. The app and the database have to change together. The former app does not work with the new database.
5. Still to do: `roles.mjs`, `app-work.mjs`, `app-login.mjs` and `phone-test.mjs` in `supabase/test-project` test the
   former way with suppliers. They have to be changed before they can run on the test project again. The same is true for
   the tests in [PHONE-TEST.md](PHONE-TEST.md).
