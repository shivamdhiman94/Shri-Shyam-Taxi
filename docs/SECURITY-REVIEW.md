# Security review before going online

**28 December 2026.** Covers the database, the login code and the app, as they are in this folder. After the owner's
approval, the 8 migrations were applied to the Supabase project `shri-shyam-taxi` (Mumbai) on the same day and
[checked there](#real-project-database-results).

**Login is not in use yet.** On the project, email sign-in is off and stays off. Phone sign-in and the SMS hook are off
too, and no server function is deployed, so nobody can sign in. The login and the admin's second step (MFA) were tested
only locally: on a computer, not on the project. MSG91 was simulated there. Real SMS delivery is still untested.

**Result:** three problems were found. Two are fixed in the migrations. The third is a bug in Supabase itself, with a
way around it that worked in the local tests. After the fixes all 575 database checks pass, locally and on the project.

| | Question | Answer |
|---|---|---|
| 1 | Is the admin's second sign-in step enforced by the database? | Yes, after fixing a gap. The whole step with an authenticator app was tested only locally |
| 2 | Are the `SECURITY DEFINER` functions, `search_path`, grants and execute rights right? | Yes. Two functions had more rights than they needed |
| 3 | Does every table have correct RLS rules, with tests for unauthorized access? | Yes: 16 tables, 32 rules, 1,472 unauthorized attempts |
| 4 | Is the OTP flow documented? | Yes: [Login and OTP](OTP-LOGIN.md). It is not in use yet |
| 5 | Does the database insist on a return date for round trips? | Yes, after fixing a gap |
| 6 | What do the automated tests say? | 575 database checks passed, locally and on the project. 44 login tests and 34 admin MFA tests passed, only locally. None failed |
| 7 | Is a secret key in the app? | No |

## What was tested where

"Locally" means on a test computer, with a temporary database, a copy of Supabase's Auth server and a simulated MSG91.
"Real project" means the Supabase project `shri-shyam-taxi`.

| | Locally | Real project |
|---|---|---|
| Database: tables, rules, rights and actions | 575 checks passed, 0 failed | 575 checks passed, 0 failed |
| Unauthorized access through the web API, with only the app's public key | Not tested | 162 attempts, all refused |
| Login and OTP | 44 tests passed, 0 failed, MSG91 simulated | **Not tested** |
| Admin second step (MFA) with an authenticator app | 34 tests passed, 0 failed, MSG91 simulated | **Not tested** |
| The `send-sms` function | 6 tests passed, 0 failed, MSG91 simulated | **Not deployed** |
| A real SMS through MSG91 | Not sent, MSG91 was only simulated | **Not tested** |
| The app's login screens | Only in a desktop browser | **Not tested** |

The 575 checks and the 162 attempts on the real project ran on 28 December 2026, at about 20:50. They were **not
repeated** when the documents were updated later that evening.

Details: [local test results](#6-local-test-results), [database results](#real-project-database-results) and
[Auth settings](#real-project-auth-settings) of the real project, and what is
[not tested against real services](#not-tested-against-real-services).

## What was found and changed

**1. Someone with an admin's phone number could have become admin.** Admin rights needed a code from an authenticator
app, but nothing said which app. If the owner added an admin who had not set up an app yet, whoever controlled that
phone number (for example with a replacement SIM card) could set one up first and was then the admin. This was
confirmed on a local copy of Supabase's Auth server. For now, the Supabase bug under 3 happens to block it, but only
until that bug is fixed. In the new version the app is set up first, and the admin list names it. Removing the app
removes the admin.

**2. A round trip could be saved with "infinity" as its return date.** PostgreSQL accepts that word as a date. It is now
refused, also as a pickup time.

**3. No admin could have been set up on a real project.** Supabase cannot register an authenticator app for an account
that only has a phone number ([bug 2872](https://github.com/supabase/auth/issues/2872), still open). The way around it is
in [Make someone an admin](../supabase/README.md#make-someone-an-admin). It was tested on the local copy, not on the
project. Both run version 2.200.0.

Smaller changes: two helper functions no longer run with the owner's rights, RLS is now also on for the private admin
list (nobody could reach it before either), and two rule names were shortened to fit PostgreSQL's limit.

## 1. Admin second step

One database function, `private.is_admin()`, decides. Every rule and action for admins asks it, on every request, so a
changed app cannot skip it. It says yes only if all of this is true:

- The sign-in token says `aal2`. Supabase Auth writes that only after a correct code, and signs the token.
- The person is on the private admin list. No app user and no server key can read or change that list.
- The authenticator app named in that list still exists, was confirmed with a code and belongs to that person.

What someone with the admin's phone number, but without the authenticator app, can do. Tested only on the local copy:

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
server function and MSG91, the limits, where each key is kept, and the remaining steps from DLT registration onwards.
The flow is not in use yet and was tested only locally.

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

## 6. Local test results

All on 28 December 2026, on PostgreSQL 17.12. Everything in this section ran on a test computer. What ran on the project
is under [Real project: database results](#real-project-database-results). The name of every check is in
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
| Admin second step (MFA) on a local copy of Supabase's Auth server, MSG91 simulated | 34 | 0 |
| Login on the same local copy: OTP valid for 2 minutes, next OTP after 30 seconds, MSG91 simulated | 44 | 0 |
| The `send-sms` function by itself, MSG91 simulated | 6 | 0 |
| Rules broken on purpose, one at a time: did the tests notice? | 407 | 0 |
| Two people changing the same record at the same moment | 26 | 0 |
| Rehearsal of `supabase db push` on an empty server on this computer, then all database tests again | 575 | 0 |

MSG91 was simulated in the login, admin and `send-sms` tests, so no SMS was sent. These tests do not show that login
works on the project, or that an SMS arrives on a phone.

On the test computer, Supabase's own database checker found 0 errors and 0 warnings. It left 26 notes: 24 indexes were
"unused" because the database was empty, and the two private tables have no rules, which is intended. The current
numbers of the real project are under [Real project: database results](#real-project-database-results). `npm audit`
found 0 known vulnerabilities in the test tools.

The results file also shows an error about a table called `public.bad`. That table was made badly on purpose, in the
temporary database on the test computer, to prove that the checker reports such mistakes. It is not in the migrations
and not on the real project.

## 7. Secrets

| Where was searched | Result |
|---|---|
| All files in the project folder | No secret keys or passwords. `mobile/.env` holds only the public address and public key |
| Everything Git has ever stored | No keys or passwords, no secret files |
| The Phase 1 APK (677 files) | No keys. It does not contain Supabase or MSG91 at all |
| Test builds of the current app for Android and iOS, with made-up secrets in the `.env` | Only the public project address and publishable key end up in the app. The `service_role` key, secret key, MSG91 key and hook secret do not |

The app reads only `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Both are made to be public and
give no rights beyond the rules above. `.env` files are kept out of Git.

## Real project: database results

Done on 28 December 2026, after the migrations were applied. The 575 database checks and the 162 access attempts ran at
about 20:50. They were **not repeated** when the documents were updated later that evening, because they try to write.
Instead, the structure, rights and rules were compared again at 23:05: nothing had changed since those checks.

| Check | Result |
|---|---|
| The 8 migrations recorded there, compared with the files in Git | The same: all 195 statements, character for character |
| Tables, columns, constraints, rules, rights, functions, triggers and indexes, compared with the tested database | The same, except one harmless detail: Supabase's own administrator `postgres` is also named on the schema `public` |
| All database tests, run on the project itself | 575 passed, 0 failed |
| A stranger who has only the app's public key, through the web API: read, add to and delete from all 14 tables, change all 101 columns, run all 13 functions, reach the private schemas | 162 attempts, all refused |
| Made-up sign-in tokens, one without a signature and one with a wrong signature | Refused |
| Supabase's own database checker, currently (read at 23:05) | 0 errors, 0 warnings, 9 notes: 7 unused indexes and the 2 private tables without rules, which is intended |
| The same checker right after the migrations | 0 errors, 0 warnings, 26 notes. The database tests then used 17 of the 24 indexes listed as unused, which leaves 9 notes |
| The current app, built for Android with the project's address and public key | No secret in it |

Every test file ran in one transaction that was rolled back, so no test data is left. The project has 16 tables: 14 in
`public` and 2 in `private`. An earlier count of 19 was wrong, because it included 3 number counters. Only
`vehicle_types` has records: the 8 vehicle types from the migrations. There are no accounts and no admins, and the first
booking will still get number 1000001.

## Real project: Auth settings

This is what the project really has, read on 28 December 2026 at 22:36. The plan is in `supabase/config.jsonc`, but
`supabase db push` applies only the migrations, not those settings. Some of them are on the project now, others are not.
`supabase config diff --remote=<project-ref>` lists the differences without changing anything.

| Setting | On the project now | Still to change |
|---|---|---|
| Phone sign-in | Off, so nobody can sign in | On, as the last step |
| Email sign-in | Off | Nothing |
| Anonymous sign-in | Off | Nothing |
| "Send SMS" hook | Off, no address entered | On, with the address and the secret of `send-sms` |
| How long an OTP is valid | 2 minutes (120 seconds) | Nothing |
| Length of an OTP | 6 digits | Nothing |
| Next OTP for the same number | After 30 seconds | Nothing |
| "Confirm phone" | On | Nothing |
| Second step by authenticator app | On | Nothing |
| Second step by SMS | Off | Nothing |
| Shortest password | 8 characters | Nothing |
| Letter and number in a password | Not enforced. Only the app asks for them | Must be enforced |
| New password only within 24 hours of signing in | Off | On |
| SMS for the whole project | 30 an hour | 100 an hour |
| Limits per internet address, in 5 minutes | 30 sign-ins and OTP requests, 30 OTP checks, 150 token requests | Nothing |
| Schemas offered by the Data API | `public`, and `graphql_public`, which does nothing while GraphQL is off | Only `public` |

No server function is deployed and no function secret is stored, so there is no MSG91 key on the project either.

## Not tested against real services

- **A real SMS.** MSG91 was simulated in every test. No real SMS has been sent.
- **The `send-sms` function on Supabase.** It is not deployed. It has run only locally.
- **Login on the project.** Sign-up, OTP, password login and password reset passed 44 tests, but only locally.
- **The admin's second step (MFA) on the project.** It passed 34 tests, but only locally. The app's screens for the
  authenticator code are not built yet.
- **Signed-in people through Supabase's web API.** Nobody can sign in yet. What they can see and do was tested in the
  project's database, where the rules are enforced.
- **The app on a phone, connected to this project.** The login screens have run only in a desktop browser, against a
  simulated server. The APK from Phase 1 does not contain the login code.

## Remaining risks

| Risk | What limits it now | What to do |
|---|---|---|
| Someone who has taken over an admin's SIM guesses the authenticator code | 15 tries a minute per internet address. From one address that is about a 6% chance in a full day | Remove the admin the same day (one command) |
| Someone guesses a customer's password | 150 tries in 5 minutes per internet address. Supabase has no lock per account | Turn on CAPTCHA before the public launch. It needs a small app change |
| Someone guesses an OTP | Each address gets about 40 tries in the 2 minutes before an OTP runs out, and there are 1,000,000 possible codes. 10 OTPs a day per number | An OTP of 8 digits would make this 100 times harder |
| Someone uses up the SMS of the whole project (30 an hour now, 100 planned), so nobody can sign up. Daily login needs no SMS | Limits per number and address | CAPTCHA, and raise the limit as the business grows |
| Someone uses up the 10 OTPs a day of another person's number. That person cannot sign up or reset the password for up to a day. Daily login needs no SMS | At most 5 OTPs an hour, so it takes over an hour | CAPTCHA makes it harder |
| Phone numbers from OTP requests are kept for a day, and longer if nobody asks for another OTP | Private table. Neither the app nor the server key can read it | Accept |
| One customer creates very many bookings or messages | Nothing yet | Add a limit before the public launch |
| A copied access token works after signing out | At most 1 hour. Blocking a person works at once | Accept |
| Someone finds out whether a number has an account, by calling Supabase directly | That number gets an SMS each time | Accept |
| Someone gets into the Supabase, MSG91 or Expo account | | Turn on two-step login for all three |

## Remaining steps

They are in the login document, in order, with the exact commands: [Remaining steps](OTP-LOGIN.md#remaining-steps). They
cover DLT and MSG91, deploying `send-sms`, turning on the SMS hook and phone sign-in, testing real OTPs, login in the
app on a phone, and the admin's authenticator screens. The owner approves each step before it starts.
