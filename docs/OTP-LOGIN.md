# Login and OTP: how it works

**Status, 28 December 2026:** the code is written and was tested on one computer, with a stand-in for MSG91.
Nothing is switched on yet. The Supabase project has the database, but phone login is still off there and no MSG91
account is connected, so no real SMS was sent.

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
| 5 | `send-sms` to MSG91 | `POST https://control.msg91.com/api/v5/otp?template_id=…&mobile=91XXXXXXXXXX&otp=…&otp_expiry=5` with the header `authkey` | It counts as sent only if the answer says `"type": "success"` |
| 6 | MSG91 to the phone | The approved SMS, with the OTP in place of `##OTP##` | |
| 7 | App to Supabase Auth | `verifyOtp({ phone, token, type: 'sms' })`, which is `POST /auth/v1/verify` | The OTP is right, at most 5 minutes old and not used before |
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
[security review](SECURITY-REVIEW.md#1-admin-second-step).

One thing is still to be built with that screen: an admin who uses "Forgot Password" must enter the authenticator code
before setting the new password. Supabase refuses it otherwise (`insufficient_aal`).

## Limits

| What | Limit | Where it is set |
|---|---|---|
| OTP | 6 digits, 5 minutes, works once | `supabase/config.jsonc` |
| Next OTP for the same number | After 60 seconds | `supabase/config.jsonc` |
| Messages to one number | 5 an hour, 10 a day | Login migration |
| Messages for the whole project | 100 an hour | `supabase/config.jsonc` |
| Asking for OTPs, and checking OTPs | For each: 30 in 5 minutes per internet address | `supabase/config.jsonc` |
| Password logins | 150 in 5 minutes per internet address, at most 30 at once | `supabase/config.jsonc` |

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

None of the secrets is in Git or in the app.

## When something fails

| What happened | What the app gets | What the person sees |
|---|---|---|
| Another OTP within 60 seconds, or a limit was reached | 429 | Too many attempts. Please wait a few minutes and try again. |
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

## Set-up, in this order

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
   `Your OTP for Shri Shyam Taxi is {#numeric#}. It is valid for 5 minutes. Do not share it with anyone.`
   On the SmartPing and Tata portals, write `{#var#}` and choose the type "numeric" separately.
4. Under PE-TM Chain, add MSG91 as telemarketer: "Walkover Web Solutions Pvt. Ltd", ID `1302157225275643280`. Fill in
   MSG91's form, then approve the chain once more in the portal. Without this, operators reject every SMS.

### 2. MSG91

1. Enter the DLT entity ID, the header and the DLT template ID.
2. Create the OTP template with exactly the approved text, and `##OTP##` in the place of the number.
3. Create an auth key for this function only, with a rule that allows only the OTP service. Turn "IP security" off for
   this key, because Supabase functions have no fixed internet address (otherwise: error 418).

### 3. Supabase

Follow the steps in [supabase/functions/send-sms/README.md](../supabase/functions/send-sms/README.md). The last one is to
send a real OTP to your own phone.

## What was tested

| Test | Result |
|---|---|
| The real Supabase Auth server (v2.200.0), the real `send-sms` function and the real migrations together | 40 passed, 0 failed |
| The `send-sms` function by itself | 6 passed, 0 failed |
| The login part of the database | 11 passed, 0 failed |

In these tests MSG91 and Supabase's web gateway were stand-ins. A real SMS, and the same flow on a real Supabase
project, still have to be tested.

## Sources

- Supabase: [Send SMS hook](https://supabase.com/docs/guides/auth/auth-hooks/send-sms-hook),
  [phone login](https://supabase.com/docs/guides/auth/phone-login),
  [rate limits](https://supabase.com/docs/guides/auth/rate-limits),
  [functions have no fixed address](https://supabase.com/docs/guides/troubleshooting/why-supabase-edge-functions-cannot-provide-static-egress-ips-for-whitelisting-3d78b0)
- MSG91: [SendOTP](https://docs.msg91.com/otp/sendotp),
  [error codes](https://msg91.com/help/api/what-are-the-reason-for-error-codes-received-under-the-api-failed),
  [IP security](https://msg91.com/help/api/what-do-you-mean-by-api-security),
  [PE-TM chain](https://msg91.com/help/dlt-registration-in-india/pe-tm-chain-binding-on-dlt),
  [variable tags](https://msg91.com/help/dlt-registration-in-india/variable-tagging-on-dlt-sms-templates),
  [documents for DLT](https://msg91.com/help/dlt-registration-in-india/step-by-step-guide-to-implement-dlt-in-sms/required-documents---dlt-registration),
  [DLT portals](https://msg91.com/help/dlt-registration-in-india/entity-registration-on-dlt-platform)
- TRAI: [direction of 18 November 2025 on template variables](https://trai.gov.in/sites/default/files/2025-11/Directions_18112025_0.PDF)
