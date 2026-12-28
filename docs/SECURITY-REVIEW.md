# Security review before going online

**28 December 2026.** Covers the database, the login code and the app, as they are in this folder. After the owner's
approval, the 8 migrations were applied to the Supabase project `shri-shyam-taxi` (Mumbai) on the same day and
[checked there](#on-the-real-project). The login settings and the SMS function are not on the project yet.

**Result:** three problems were found. Two are fixed in the migrations. The third is a bug in Supabase itself, with a
tested way around it. After the fixes all 575 database checks pass, on a test computer and on the real project. What is
still untested is listed under [Not tested yet](#not-tested-yet).

| | Question | Answer |
|---|---|---|
| 1 | Is the admin's second sign-in step enforced by the database? | Yes, after fixing a gap |
| 2 | Are the `SECURITY DEFINER` functions, `search_path`, grants and execute rights right? | Yes. Two functions had more rights than they needed |
| 3 | Does every table have correct RLS rules, with tests for unauthorized access? | Yes: 16 tables, 32 rules, 1,472 unauthorized attempts |
| 4 | Is the OTP flow documented? | Yes: [Login and OTP](OTP-LOGIN.md) |
| 5 | Does the database insist on a return date for round trips? | Yes, after fixing a gap |
| 6 | What do the automated tests say? | 575 passed, 0 failed |
| 7 | Is a secret key in the app? | No |

## What was found and changed

**1. Someone with an admin's phone number could have become admin.** Admin rights needed a code from an authenticator
app, but nothing said which app. If the owner added an admin who had not set up an app yet, whoever controlled that
phone number (for example with a replacement SIM card) could set one up first and was then the admin. This was
confirmed on the real Supabase Auth server. For now, the Supabase bug under 3 happens to block it, but only until that
bug is fixed. In the new version the app is set up first, and the admin list names it. Removing the app removes the
admin.

**2. A round trip could be saved with "infinity" as its return date.** PostgreSQL accepts that word as a date. It is now
refused, also as a pickup time.

**3. No admin could have been set up on a real project.** Supabase cannot register an authenticator app for an account
that only has a phone number ([bug 2872](https://github.com/supabase/auth/issues/2872), still open). The way around it is
in [Make someone an admin](../supabase/README.md#make-someone-an-admin) and was tested on the real Auth server.

Smaller changes: two helper functions no longer run with the owner's rights, RLS is now also on for the private admin
list (nobody could reach it before either), and two rule names were shortened to fit PostgreSQL's limit.

## 1. Admin second step

One database function, `private.is_admin()`, decides. Every rule and action for admins asks it, on every request, so a
changed app cannot skip it. It says yes only if all of this is true:

- The sign-in token says `aal2`. Supabase Auth writes that only after a correct code, and signs the token.
- The person is on the private admin list. No app user and no server key can read or change that list.
- The authenticator app named in that list still exists, was confirmed with a code and belongs to that person.

What someone with the admin's phone number, but without the authenticator app, can do. Tested on the real Auth server:

| Attempt | Result |
|---|---|
| Read or change admin data after signing in by OTP | Refused |
| Set up their own authenticator app, or remove the admin's | Refused (`insufficient_aal`) |
| Set a new password, or change the phone number | Refused (`insufficient_aal`) |
| Change their token to say `aal2` | Refused, because the signature no longer fits |
| Use a token from before the app was removed | Refused at once, although the token itself is still valid |

The function `my_role()` calls such a person an admin before the second step. It only tells the app to ask for the code
and gives no rights.

## 2. Functions and rights

There are 38 functions. All have `search_path = ''`, all belong to `postgres`, and none runs text as SQL. Nobody can run
any of them without signing in.

These 20 are `SECURITY DEFINER`. All of them are in the `private` schema, which the API does not offer:

| Function | Who can run it | What it checks |
|---|---|---|
| `is_admin` | Signed in | See section 1 |
| `active_user_id`, `my_role`, `my_supplier_id`, `my_driver_id`, `my_assigned_booking_ids` | Signed in | They only answer about the person asking. A blocked person gets nothing |
| `confirm_booking`, `assign_booking`, `unassign_booking` | Signed in | Admin, before anything else |
| `set_trip_crew` | Signed in | The booking is assigned to the person's own supplier account, or admin. Driver and vehicle must be that supplier's |
| `start_trip`, `complete_trip` | Signed in | The booking is assigned to the person now, or admin |
| `cancel_booking` | Signed in | The person's own booking before the trip starts, or admin |
| `trip_details` | Signed in | The customer, the assigned supplier or driver, or admin. Phone numbers only while assigned or on trip |
| `my_driver_invites`, `accept_driver_invite` | Signed in | The invite is for the person's own verified number |
| `register_push_token` | Signed in | The account is active. The device is saved for that person only |
| `handle_verified_phone`, `log_booking_status` | Nobody, only triggers | |
| `allow_otp_message` (login) | Server key | |

The other 18 run with the caller's own rights: the 12 actions the app can call, the server's version of
`allow_otp_message`, and 5 internal ones that nobody can call.

| Who | Tables | Functions |
|---|---|---|
| Visitor (`anon`) | None | None |
| Signed in (`authenticated`) | Reads what RLS allows. Can write only listed columns, again limited by RLS. Can delete nothing except their own notification tokens | The 12 actions, and the 17 private functions behind the actions and rules |
| Server key (`service_role`) | Everything in `public`, except changing the status history. Not the private tables | `allow_otp_message` |

Booking status and assignments have no direct write right, not even for admins. They change only through the actions.
New tables and functions are closed until a migration opens them.

## 3. Tables and unauthorized access

Eight kinds of people tried to get at the records of customer A and supplier one: a visitor, a sign-in without a
profile, a blocked customer, another customer, a supplier who is not approved, another supplier, their driver, and an
admin who skipped the second step. On each table they tried to read, to change every single column, to delete, to empty
the table and to add forged records.

| Table | RLS rules | Attempts | Got through |
|---|---|---|---|
| `profiles` | 2 | 80 | 0 |
| `customers` | 2 | 64 | 0 |
| `suppliers` | 3 | 88 | 0 |
| `vehicle_types` | 3 | 80 | 7, as intended: everyone signed in may read this list |
| `drivers` | 3 | 112 | 0 |
| `vehicles` | 3 | 96 | 0 |
| `bookings` | 3 | 144 | 0 |
| `booking_assignments` | 1 | 104 | 0 |
| `booking_status_history` | 1 | 80 | 0 |
| `payments` | 3 | 120 | 0 |
| `notifications` | 2 | 88 | 0 |
| `push_tokens` | 2 | 72 | 0 |
| `conversations` | 2 | 72 | 0 |
| `messages` | 2 | 88 | 0 |
| `private.admins` | None, closed to everyone | 56 | 0 |
| `private.otp_messages` (login) | None, closed to everyone | 48 | 0 |
| 10 actions on other people's bookings and invites | | 80 | 0 |
| **Total** | **32** | **1,472** | **0 that should not** |

The same attempts by the right people do get through, so the refusals mean something. Who may do what on each table is in
[supabase/README.md](../supabase/README.md#who-can-see-and-change-what).

## 4. OTP flow

It has its own document: [Login and OTP](OTP-LOGIN.md). It lists every request between the app, Supabase Auth, the
server function and MSG91, the limits, where each key is kept, and the set-up from DLT registration onwards.

## 5. Round trips

```sql
check ((trip_type = 'round_trip') = (return_at is not null))
check (return_at > pickup_at)
check (isfinite(pickup_at) and isfinite(return_at))
```

| Attempt by a customer, an admin, server code and the database owner | Result |
|---|---|
| Round trip without a return date | Refused |
| Round trip with "infinity" as the return date | Refused |
| Round trip that returns before it starts | Refused |
| One-way trip with a return date | Refused |
| Round trip with a real return date | Saved |

Removing the return date later, or turning a one-way trip into a round trip without one, is refused too, for everyone who
can change bookings at all.

## 6. Test results

All on 28 December 2026, on PostgreSQL 17.12. The name of every check is in
[security-review-results.txt](security-review-results.txt).

| Database tests (`npm test`) | Passed | Failed |
|---|---|---|
| 01 Locked by default | 31 | 0 |
| 02 Who sees what | 12 | 0 |
| 03 Accounts and roles | 57 | 0 |
| 04 Customers | 44 | 0 |
| 05 Suppliers and drivers | 67 | 0 |
| 06 Admins | 42 | 0 |
| 07 Booking rules, with round trips | 45 | 0 |
| 08 Chat and notifications | 32 | 0 |
| 09 Data rules | 73 | 0 |
| 10 Login | 11 | 0 |
| 11 Admin second step (new) | 19 | 0 |
| 12 Unauthorized access (new) | 142 | 0 |
| **Total** | **575** | **0** |

| Other checks | Passed | Failed |
|---|---|---|
| Admin second step on the real Supabase Auth server (v2.200.0) | 34 | 0 |
| Login flow on the same server, with a stand-in for MSG91 | 40 | 0 |
| The `send-sms` function by itself | 6 | 0 |
| Rules broken on purpose, one at a time: did the tests notice? | 407 | 0 |
| Two people changing the same record at the same moment | 26 | 0 |
| Rehearsal of `supabase db push` on an empty server on this computer, then all database tests again | 575 | 0 |

Supabase's own database checker found no warnings or errors. It left 26 notes: 24 indexes are "unused" because the
database is empty, and the two private tables have no rules, which is intended. `npm audit` found 0 known
vulnerabilities in the test tools.

## 7. Secrets

| Where was searched | Result |
|---|---|
| All files in the project folder | No keys or passwords |
| Everything Git has ever stored | No keys or passwords, no secret files |
| The Phase 1 APK (677 files) | No keys. It does not contain Supabase or MSG91 at all |
| Test builds of the current app for Android and iOS, with made-up secrets in the `.env` | Only the public project address and publishable key end up in the app. The `service_role` key, secret key, MSG91 key and hook secret do not |

The app reads only `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Both are made to be public and
give no rights beyond the rules above. `.env` files are kept out of Git.

## On the real project

Done right after the migrations were applied.

| Check | Result |
|---|---|
| Tables, columns, constraints, rules, rights, functions, triggers and indexes, compared with the tested database | The same |
| All database tests, run on the project itself | 575 passed, 0 failed |
| A stranger who has only the app's public key, through the web API: read, add to and delete from all 14 tables, change all 101 columns, run all 13 functions, reach the private schemas | 162 attempts, all refused |
| Made-up sign-in tokens, one without a signature and one with a wrong signature | Refused |
| Supabase's own database checker | No warnings or errors, the same 26 notes |
| The current app, built for Android with the project's address and public key | No secret in it |

Every test file ran in one transaction that was rolled back, so no test data is left. The project holds only the 8
vehicle types from the migrations, and the first booking will still get number 1000001.

## Not tested yet

- **Signed-in people through Supabase's web API.** Nobody can sign in yet. What they can see and do was tested in the
  project's database, where the rules are enforced.
- **The app on a phone, connected to this project.**
- **A real SMS through MSG91.**
- **The app's screens for the authenticator code.** They are not built yet.

## Remaining risks

| Risk | What limits it now | What to do |
|---|---|---|
| Someone who has taken over an admin's SIM guesses the authenticator code | 15 tries a minute per internet address. From one address that is about a 6% chance in a full day | Remove the admin the same day (one command) |
| Someone guesses a customer's password | 150 tries in 5 minutes per internet address. Supabase has no lock per account | Turn on CAPTCHA before the public launch. It needs a small app change |
| Someone guesses an OTP | Each address gets about 60 tries before an OTP runs out, and there are 1,000,000 possible codes. 10 OTPs a day per number | An OTP of 8 digits would make this 100 times harder |
| Someone uses up the 100 SMS an hour, so nobody can sign up. Daily login still works | Limits per number and address | CAPTCHA, and raise the limit as the business grows |
| One customer creates very many bookings or messages | Nothing yet | Add a limit before the public launch |
| A copied access token works after signing out | At most 1 hour. Blocking a person works at once | Accept |
| Someone finds out whether a number has an account, by calling Supabase directly | That number gets an SMS each time | Accept |
| Someone gets into the Supabase, MSG91 or Expo account | | Turn on two-step login for all three |

## Settings to check on the real project

`supabase db push` applies the migrations only, not the login settings in `supabase/config.jsonc`.
`supabase config diff --remote` lists every difference without changing anything. On 28 December 2026:

| Setting | On the project | Has to be |
|---|---|---|
| Phone provider | Off, so nobody can sign in | On, together with the SMS function |
| Email provider | On, as in every new project. Someone with the public key could make an account by email. It gets no profile and can read only the list of vehicle types | Off |
| Password rules, OTP lifetime, SMS limits | Supabase's defaults | As in `config.jsonc` |
| Schemas offered by the Data API | `public`, and `graphql_public`, which does nothing while GraphQL is off | Only `public` |
| "Confirm phone" | On | On |
| Anonymous sign-ins | Off | Off |
| Second step by authenticator app / by SMS | On / off | On / off |
