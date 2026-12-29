# Login and OTP: how it works

**Status, 28 December 2026: not in use yet. Nobody can sign in.**

| | State |
|---|---|
| Tested only locally, with a simulated MSG91 | Login and OTP, the admin's second step (MFA), the `send-sms` function |
| On the real Supabase project | The database with all 8 migrations, tested there, and the OTP times below |
| Off on the real project | Phone sign-in and the SMS hook. Email sign-in is off too, and stays off. No function is deployed and no MSG91 key is stored |
| Not tested against real services | Real SMS delivery, login and MFA on the project, the app's login on a phone |
| Not built | The app's screens for the authenticator code |

What is left to do: [Remaining steps](#remaining-steps). This is how people will sign in:

| Situation | What the person does |
|---|---|
| New account | Mobile number, OTP by SMS, then chooses a password |
| Forgotten password | The same, with a new password |
| Daily login | Mobile number and password, no SMS |
| Admin | The same as everyone, plus a code from an authenticator app (this screen is not built yet) |

## Who does what

| Part | What it does |
|---|---|
| App (`mobile/src/auth/`) | Asks for an OTP, sends back what the person typed, keeps the session. It never talks to MSG91 |
| Supabase Auth | Makes the OTP, checks it, keeps the password as a bcrypt hash, starts and ends sessions |
| Server function `send-sms` (`supabase/functions/`) | Hands each OTP from Supabase Auth to MSG91 |
| MSG91 | Delivers the SMS with the DLT-approved template. It does not decide whether an OTP is right |
| Database (migration `20261228120000_login`) | Limits messages per number and creates the profile once a number is verified |

## New account, step by step

| | From, to | What is sent | What is checked |
|---|---|---|---|
| 1 | App to Supabase Auth | `signInWithOtp({ phone: '+91XXXXXXXXXX', options: { shouldCreateUser: true } })`, which is `POST /auth/v1/otp` | Limits per internet address, per number and for the whole project |
| 2 | Inside Supabase Auth | Creates an unverified login if the number is new, and makes a random 6-digit OTP | |
| 3 | Supabase Auth to `send-sms` | `POST /functions/v1/send-sms` with `{ user, sms: { otp, phone } }`. This is the "Send SMS" hook | The signature, made with a secret only these two know. Then: is it an Indian mobile number? |
| 4 | `send-sms` to the database | `POST /rest/v1/rpc/allow_otp_message` with the Supabase server key | At most 5 messages an hour and 10 a day for this number |
| 5 | `send-sms` to MSG91 | `POST https://control.msg91.com/api/v5/otp?template_id=…&mobile=91XXXXXXXXXX&otp=…&otp_expiry=2` with the header `authkey` | It counts as sent only if the answer says `"type": "success"` |
| 6 | MSG91 to the phone | The approved SMS, with the OTP in place of `##OTP##` | |
| 7 | App to Supabase Auth | `verifyOtp({ phone, token, type: 'sms' })`, which is `POST /auth/v1/verify` | The OTP is right, at most 2 minutes old and not used before |
| 8 | Supabase Auth to the database | Marks the number as verified. The database then removes any password set before this moment, and creates the profile and customer record | |
| 9 | Supabase Auth to the app | An access token (1 hour) and a refresh token (works once) | The app asks for `my_role`. A blocked account has none and is signed out |
| 10 | App to Supabase Auth | `updateUser({ password })`, which is `PUT /auth/v1/user` | At least 8 characters with a letter and a number. This signs out all other phones |

Until step 10 is done, the session is only in memory. With "Remember Me" it then goes into the phone's secure
storage (Keychain or Keystore), and is forgotten after 30 days without use.

Some details matter when changing this:

- **Step 8 removes old passwords on purpose.** Anyone can start a sign-up with someone else's number and a
  password of their own. That password must not start working when the real owner verifies the number.
- **Supabase Auth stores the OTP only as a hash**, and only after `send-sms` reported success. After a failed
  message, the person can try again at once.
- **Supabase Auth waits 5 seconds in total.** So `send-sms` waits at most 1.5 seconds for step 4 and 3 seconds
  for step 5. If step 4 gives no answer, no message is sent.
- **`send-sms` reports a refusal as HTTP 200 with the error inside.** Supabase Auth turns every other status into
  a plain error 500. MSG91 also reports errors with HTTP 200, which is why step 5 reads the answer.
- **The OTP is never written to a log.**

## Forgotten password

The same steps, with `shouldCreateUser: false` in step 1. If the number has no account, no SMS is sent. The app
shows the same screen either way ("If +91 … has an account, we sent it an OTP"), so it does not reveal who has an
account.

## Daily login

`signInWithPassword({ phone, password })`, which is `POST /auth/v1/token?grant_type=password`. A wrong password and
an unknown number get the same answer. When the access token runs out after 1 hour, the app swaps the refresh token
for a new pair. If an old refresh token is used again, that login ends.

## Admins

The login above gives an admin only the rights of a customer. Admin rights start after a code from the authenticator
app: `mfa.challenge` and `mfa.verify`, after which the token says `aal2`. The database checks this on every request.
See [Make someone an admin](../supabase/README.md#make-someone-an-admin) and the
[security review](SECURITY-REVIEW.md#1-admin-second-step). The app has no screens for this yet:
[step 7](#7-admin-mfa-screens-in-the-app).

## Limits

| What | Limit | On the real project, 28 December 2026 | Where it is set |
|---|---|---|---|
| OTP | 6 digits, 2 minutes, works once | The same | `supabase/config.jsonc` |
| Next OTP for the same number | After 30 seconds | The same | `supabase/config.jsonc` |
| Messages to one number | 5 an hour, 10 a day | The same | Login migration |
| Messages for the whole project | 100 an hour | **Still 30 an hour** | `supabase/config.jsonc` |
| Asking for OTPs, and checking OTPs | For each: 30 in 5 minutes per internet address | The same | `supabase/config.jsonc` |
| Password logins | 150 in 5 minutes per internet address, at most 30 at once | The same | `supabase/config.jsonc` |

The project also does not ask for a letter and a number in a password yet. Only the app does. The full list of its
settings is in the [security review](SECURITY-REVIEW.md#real-project-auth-settings).

Supabase Auth has no limit per account for wrong OTPs or wrong passwords. What that means is in the
[security review](SECURITY-REVIEW.md#remaining-risks).

## Where each key is kept

| Value | Where | Secret? |
|---|---|---|
| Project address and publishable key | In the app | No. They are made to be public and give no rights by themselves |
| `SEND_SMS_HOOK_SECRET` | Supabase: function secrets, and the hook's own setting | Yes |
| `MSG91_AUTH_KEY` | Supabase: function secrets | Yes |
| `MSG91_TEMPLATE_ID` | Supabase: function secrets | No |
| Supabase server key | Supabase gives it to the function by itself | Yes. It skips all access rules |

None of the secrets is in Git or in the app. None is stored on the Supabase project yet either: that is
[step 3](#3-deploy-the-send-sms-function).

## When something fails

| What happened | What the app gets | What the person sees |
|---|---|---|
| Another OTP within 30 seconds, or a limit was reached | 429 | Too many attempts. Please wait a few minutes and try again. |
| MSG91 refused or did not answer | 500 | Something went wrong. Please try again. |
| The OTP is wrong, too old or used | 403 `otp_expired` | This OTP is wrong or has expired. |
| The number or password is wrong | 400 `invalid_credentials` | The mobile number or password is not correct. |
| The account is blocked | A login without a role | This account is blocked. Please contact support. |

The function's log in the Supabase dashboard shows MSG91's own message, without the OTP. Common MSG91 codes:

| Code | Meaning |
|---|---|
| 207 | The auth key is wrong |
| 211 | The DLT template ID is missing |
| 301 | No balance left |
| 400, 401 | The template ID is wrong, or the template is not approved |
| 418 | The auth key accepts requests only from listed internet addresses |

## What was tested

**Locally, on one computer.** MSG91 and Supabase's web gateway were simulated, so no SMS was sent:

| Test | Result |
|---|---|
| Login: a copy of Supabase's Auth server (v2.200.0, as on the project), the `send-sms` function and the migrations together | 44 passed, 0 failed |
| Admin second step (MFA) on the same copy | 34 passed, 0 failed |
| The `send-sms` function by itself | 6 passed, 0 failed |
| The login part of the database | 11 passed, 0 failed |

The app's login screens have run only in a desktop browser, against a simulated server. Never on Android or iOS.

**On the real Supabase project.** Only the database. Its login part passed there too: 11 passed, 0 failed. They belong
to the 575 database checks in the [security review](SECURITY-REVIEW.md#what-was-tested-where). Those checks and 162
access attempts ran on 28 December 2026, at about 20:50. They were **not repeated** when the documents were updated
later that evening.

**Not tested against real services.** A real SMS through MSG91, the `send-sms` function on Supabase, login and MFA on
the project, and the app on a phone. The local tests do not show that these work. Until these pass too, login is not
finished.

## Remaining steps

In this order. The owner approves each step before it starts.

| | Step | Who | State on 28 December 2026 |
|---|---|---|---|
| 1 | DLT registration | Owner | Open. First confirm which documents are available |
| 2 | MSG91: template and auth key | Owner | Open |
| 3 | Deploy the `send-sms` function | Owner enters the secrets, developer deploys | Not deployed, no secrets stored |
| 4 | Turn on the SMS hook and phone sign-in | Developer | Both off |
| 5 | Test real OTPs | Owner and developer | Possible after step 4 |
| 6 | Login in the app, on a phone | Developer builds, owner tests | Written, never run on a phone |
| 7 | Admin MFA screens in the app | Developer | Not built |

The commands are for Git Bash, in the project folder, with version 3 of the Supabase CLI signed in to the owner's
account. `<project-ref>` is the project's ID. Deploying the function and pushing the whole settings file have not been
tried on the real project yet.

### 1. DLT registration

This comes first because others have to approve it. MSG91 says to expect a few days for the registration and one or
two more for the header.

1. Register the business as a Principal Entity on one operator's DLT portal, for example Airtel, Jio or Vi. MSG91
   recommends SmartPing for a quick approval, which charges ₹5,000 plus GST. Check the current fee of the portal you
   choose. Have ready:
   - PAN card. This one is required. A sole proprietor may be able to use their personal PAN.
   - Proof of address: GST, incorporation or Shop & Establishment certificate.
   - Letter of authorization on the company's letterhead, using the portal's own form.
   - ID proof of the person named in that letter.
2. Register a header, the 6-letter sender name shown on the SMS.
3. Register the content template in the category "Service Implicit", for example:
   `Your OTP for Shri Shyam Taxi is {#numeric#}. It is valid for 2 minutes. Do not share it with anyone.`
   On the SmartPing and Tata portals, write `{#var#}` and choose the type "numeric" separately.
4. Under PE-TM Chain, add MSG91 as telemarketer: "Walkover Web Solutions Pvt. Ltd", ID `1302157225275643280`. Fill in
   MSG91's form, then approve the chain once more in the portal. Without this, operators reject every SMS.

### 2. MSG91

1. Enter the DLT entity ID, the header and the DLT template ID.
2. Create the OTP template with exactly the approved text, and `##OTP##` in the place of the number. Then note the
   template ID that MSG91 shows for it in its OTP section. The function needs this one, not the DLT template ID.
3. Create an auth key for this function only, with a rule that allows only the OTP service. Turn "IP security" off for
   this key, because Supabase functions have no fixed internet address (otherwise: error 418).
4. Make sure there is balance for SMS (otherwise: error 301).

### 3. Deploy the `send-sms` function

What the function does is in [its own README](../supabase/functions/send-sms/README.md).

1. Make the secret that Supabase Auth and the function share. Keep it in a password manager, because step 4 needs it
   again:

   ```bash
   echo "v1,whsec_$(openssl rand -base64 32)"
   ```

2. In the Supabase dashboard, under Edge Functions > Secrets, the owner adds `SEND_SMS_HOOK_SECRET` (the value from 1),
   `MSG91_AUTH_KEY` and `MSG91_TEMPLATE_ID`. These values never go into a chat, a file of this project or Git.
3. Deploy the function. Docker is not needed:

   ```bash
   supabase functions deploy send-sms --use-api --remote=<project-ref>
   ```

4. Send it a request that Supabase Auth did not sign. This sends no SMS:

   ```bash
   curl -X POST "https://<project-ref>.supabase.co/functions/v1/send-sms"
   ```

   The answer must contain `Invalid signature`. Then the function runs, has its secrets and refuses strangers. If it
   asks for an authorization header instead, `verify_jwt` is still on for this function. With any other answer, look at
   the function's log in the dashboard before going on. If a secret is missing, the log names it.

### 4. Turn on the SMS hook and phone sign-in

After this step, anyone with an Indian mobile number can ask for an OTP, and each SMS costs money. The hook comes first,
because it is the project's only way to send an SMS.

1. Give the terminal the address of the function and the secret from step 3. `supabase/config.jsonc` reads both from
   there. After the second line, paste the secret and press Enter. It stays invisible:

   ```bash
   export SEND_SMS_HOOK_URI="https://<project-ref>.supabase.co/functions/v1/send-sms"
   read -rs SEND_SMS_HOOK_SECRET && export SEND_SMS_HOOK_SECRET
   ```

2. In `supabase/config.jsonc`, set `enabled` to `true` under `send_sms`. Then list the differences. This only reads:

   ```bash
   supabase config diff --remote=<project-ref>
   ```

   Expect `auth.hook.send_sms.enabled` and `auth.hook.send_sms.uri`, and the four settings that the project still lacks:
   `api.schemas`, `auth.email.secure_password_change`, `auth.password_requirements` and `auth.rate_limit.sms_sent`.
   Lines marked `[remote-only]` do not matter, because a push leaves them alone. If any other setting is listed, stop.
3. Apply them. The command shows the changes once more and asks before it writes:

   ```bash
   supabase config push --remote=<project-ref>
   ```

4. Now set `enabled` to `true` under `sms` too, and repeat 2 and 3. The new line, `auth.sms.enable_signup`, is phone
   sign-in.
5. Read the settings from the project again, and update the table in the
   [security review](SECURITY-REVIEW.md#real-project-auth-settings).

Both switches are also in the Supabase dashboard, under Authentication > Hooks and Authentication > Sign In / Providers.
To stop all logins again, turn the phone provider off there, and set `enabled` under `sms` back to `false`.

### 5. Test real OTPs

With the owner's own phone, and without the app, so that a mistake is easy to find. So far these commands and lines 1 to
7 have run only on the local test server, with a simulated MSG91. The publishable key is in the dashboard, under Project
Settings > API Keys.

```bash
API="https://<project-ref>.supabase.co/auth/v1"
KEY="<publishable-key>"
PHONE="+91XXXXXXXXXX"

# Ask for an OTP.
curl -s -w ' %{http_code}\n' "$API/otp" -H "apikey: $KEY" -H 'Content-Type: application/json' \
  -d "{\"phone\":\"$PHONE\"}"

# Check an OTP. This prints only the status, because the answer to a right OTP contains sign-in tokens.
OTP="123456"
curl -s -o /dev/null -w '%{http_code}\n' "$API/verify" -H "apikey: $KEY" -H 'Content-Type: application/json' \
  -d "{\"type\":\"sms\",\"phone\":\"$PHONE\",\"token\":\"$OTP\"}"
```

| | Do this | Expected |
|---|---|---|
| 1 | Ask for an OTP. Note how long the SMS takes, because the OTP works for only 2 minutes | 200. The SMS has the approved text, the right sender and 6 digits |
| 2 | Ask again at once | 429 and no SMS |
| 3 | Check a wrong OTP | 403 |
| 4 | Check the right OTP | 200 |
| 5 | Check the same OTP again | 403 |
| 6 | Ask for an OTP, ask again after 30 seconds, and check the older one | 403 |
| 7 | Check the newer one after more than 2 minutes | 403 |
| 8 | Do 1 and 4 with a phone on another network (Airtel, Jio, Vi, BSNL) | The same |
| 9 | Read the function's log in Supabase, and the delivery report in MSG91 | No OTP in the log, every SMS delivered |

Lines 1 to 7 send 3 SMS to the owner's number. The limit is 5 an hour.

### 6. Login in the app, on a phone

The code for sign-up, login and password reset is in `mobile/src/auth/` and `mobile/src/screens/`. The APK from Phase 1
does not contain it.

1. Fill in `mobile/.env` as described in `mobile/.env.example`, and try the app with Expo Go
   ([how to start it](../mobile/README.md)).
2. For a new APK, store the same two values at Expo, because `mobile/.env` is not sent to its build server. Both are
   public. Then build:

   ```bash
   cd mobile
   npx eas-cli env:set --environment preview --visibility plaintext \
     --name EXPO_PUBLIC_SUPABASE_URL --value "https://<project-ref>.supabase.co"
   npx eas-cli env:set --environment preview --visibility plaintext \
     --name EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY --value "<publishable-key>"
   npx eas-cli build --platform android --profile preview
   ```

3. Check on a real phone:

   | Do this | Expected |
   |---|---|
   | Create an account with a new number | OTP by SMS, then a password, then the home screen |
   | Choose a password without a number | Refused |
   | Close and open the app, with and without "Remember Me" | Signed in with it, signed out without it |
   | Log out, then log in | Only the password is needed, no SMS |
   | Press "Resend OTP" | Possible after 30 seconds |
   | Use "Forgot Password" while signed in on a second phone | The new password works. The second phone is signed out within an hour |
   | Turn off the internet and log in | A clear message, no crash |
   | Use the keyboard, the back button and OTP autofill, on a small and a large phone | Every field stays visible and works |

Not written yet: the app does not use the person's role, except to refuse blocked accounts. After login, everyone sees
the same screens with sample data. Screens by role and real bookings are later steps, and so is an iPhone build.

### 7. Admin MFA screens in the app

The app has no code for the second step yet. The calls are in `@supabase/supabase-js`, which the app already uses.

1. **Set up the authenticator app.** `mfa.enroll({ factorType: 'totp' })` returns a QR code and a secret. The screen
   must also show the secret as text, because nobody can scan a QR code on the phone they are holding.
   `mfa.challengeAndVerify({ factorId, code })` then confirms the first code. People need this screen before they are on
   the admin list, so it cannot depend on the role `admin`.
2. **Ask for the code after login**, when `my_role` says `admin` and `mfa.getAuthenticatorAssuranceLevel()` says `aal1`.
   `mfa.listFactors()` gives the `factorId`. After the right code the token says `aal2`, and admin rights start.
3. **Ask for the code in "Forgot Password"**, before the new password. Supabase refuses it otherwise
   (`insufficient_aal`).
4. **Test it**, first locally, then on the project with the first admin:
   [Make someone an admin](../supabase/README.md#make-someone-an-admin). Also try a wrong code, a new phone and removing
   the admin.

The admin's own screens, for bookings, suppliers and fares, are a later step.

## Sources

- Supabase: [Send SMS hook](https://supabase.com/docs/guides/auth/auth-hooks/send-sms-hook),
  [phone login](https://supabase.com/docs/guides/auth/phone-login),
  [rate limits](https://supabase.com/docs/guides/auth/rate-limits),
  [function secrets](https://supabase.com/docs/guides/functions/secrets),
  [authenticator apps](https://supabase.com/docs/guides/auth/auth-mfa/totp),
  [functions have no fixed address](https://supabase.com/docs/guides/troubleshooting/why-supabase-edge-functions-cannot-provide-static-egress-ips-for-whitelisting-3d78b0)
- MSG91: [SendOTP](https://docs.msg91.com/otp/sendotp),
  [error codes](https://msg91.com/help/api/what-are-the-reason-for-error-codes-received-under-the-api-failed),
  [IP security](https://msg91.com/help/api/what-do-you-mean-by-api-security),
  [PE-TM chain](https://msg91.com/help/dlt-registration-in-india/pe-tm-chain-binding-on-dlt),
  [variable tags](https://msg91.com/help/dlt-registration-in-india/variable-tagging-on-dlt-sms-templates),
  [documents for DLT](https://msg91.com/help/dlt-registration-in-india/step-by-step-guide-to-implement-dlt-in-sms/required-documents---dlt-registration),
  [DLT portals](https://msg91.com/help/dlt-registration-in-india/entity-registration-on-dlt-platform)
- Expo: [environment variables](https://docs.expo.dev/eas/environment-variables/)
- TRAI: [direction of 18 November 2025 on template variables](https://trai.gov.in/sites/default/files/2025-11/Directions_18112025_0.PDF)
