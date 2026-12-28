# Login and OTP messages

| Step | How |
|---|---|
| Daily login | Mobile number + password |
| New account, forgotten password | OTP by SMS, then a new password |

Supabase Auth keeps the passwords (bcrypt), makes and checks the OTPs, and runs the sessions. This
function only hands each OTP to MSG91.

## Limits

| What | Limit | Set in |
|---|---|---|
| OTP | 6 digits, 2 minutes, works once | `config.jsonc` |
| New OTP for the same number | After 30 seconds, 5 an hour, 10 a day | `config.jsonc`, migration `20261228120000_login` |
| OTPs for the whole project | 100 an hour | `config.jsonc` |
| Wrong OTPs or passwords | Per internet address, not per account | `config.jsonc` |
| Access token | 1 hour, then renewed with a refresh token that works once | `config.jsonc` |
| Remembered login | Forgotten after 30 days without use | `mobile/src/auth/sessionStorage.ts` |

Only Indian numbers (+91) get messages.

## Set up (needs the project owner)

1. In MSG91, get the DLT-approved OTP template and an auth key.
2. Create the Supabase project. The address of this function is then known:
   `https://<project-ref>.supabase.co/functions/v1/send-sms`
3. Make a hook secret: `v1,whsec_` followed by at least 32 random characters in base64.
4. In the terminal, set `SEND_SMS_HOOK_URI` (that address) and `SEND_SMS_HOOK_SECRET`. The Supabase
   CLI reads both through `config.jsonc`. Once the hook is set to `true` there, it refuses
   `supabase db push` without them. Then apply the migrations.
5. In the Supabase dashboard, set the function secrets `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID` and
   `SEND_SMS_HOOK_SECRET` (the same one). Never put them in a file in Git.
6. Deploy this function, then turn on the "Send SMS" hook under Authentication > Hooks with the same
   address and secret. After that, turn on the phone provider. Both are off in `config.jsonc` until
   the owner approves going live; set them to `true` there as well.
7. Check that the settings under Authentication match `config.jsonc`. "Confirm phone" must be on.
8. Copy `mobile/.env.example` to `mobile/.env` and fill in the project address and publishable key.
9. Send one real OTP to your own phone. The MSG91 request has only been tested with a stand-in.

## Tests

```bash
npx deno test --config supabase/functions/send-sms/deno.json supabase/functions/send-sms
```
