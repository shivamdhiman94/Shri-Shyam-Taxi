# Deleting an account

Written for the owner and for developers. Google and Apple require that people can delete their account in the app, and
Google also wants a web page for it.

**Where things stand:** built and tested on this computer. The migration `20261230100000_account_deletion` is **not yet on
the test project and not on the real project**.

## What happens

The person opens Profile > Delete Account, reads what goes and what stays, and confirms. Everything happens or nothing
does.

| Data | After the deletion |
|---|---|
| Name, number, city, login on every phone | Deleted |
| Chats with both sides, pictures, notifications, phone address for push | Deleted |
| Pickup and drop address, notes, reasons and payment notes of their bookings | Deleted |
| Booking number, date, vehicle, status, fare, payments with the UPI reference | Stay, for the accounts |
| Driver: licence, photo, number | Deleted. The supplier no longer sees the driver |
| Supplier: business name and the drivers they entered | Deleted. Vehicles stay with their registration number, but not active |

- **Open bookings and trips come first.** They must be finished, cancelled or given to someone else.
- **Unpaid trips do not stop it.** The booking then stays unpaid, and nobody can call the person any more.
- **The same number can sign up again** and gets a new, empty account.
- **Blocked people cannot do it themselves**, or a block would be worth nothing. They can call the office.
- **Admins cannot do it.** The owner first removes them from the admin list, see [supabase/README.md](../supabase/README.md).
- **Pictures** are deleted by the server function `send-push`, the next time it runs. **Until that function is deployed,
  the files stay in the storage.** `private.files_to_delete` lists them.

## When someone calls instead

First make sure that the person really owns the number. If they are blocked, unblock them. Then, in the SQL editor of the
Supabase dashboard, run both lines together:

```sql
select set_config('request.jwt.claims', json_build_object('sub', id)::text, true) from public.profiles where phone = '+91XXXXXXXXXX';
select private.delete_my_account();
```

## Pages for the stores

The folder [website](../website) has two pages. They must be online before the app goes to the Play Store.

| Page | Used for |
|---|---|
| `privacy-policy.html` | "Privacy policy" in the store. Written by `npm run website` in `mobile/` from the text in the app |
| `delete-account.html` | "Delete account URL" in the data safety form |

**The privacy policy is a draft.** The owner has to check it, best with a lawyer, above all:

- The full legal name and address of the business, and who answers complaints. They are not in the text yet
- "We do not sell your data and show no advertising"
- How long bookings and payments must be kept
- That the servers are in Mumbai, and which company sends the SMS

## Apply and undo

**Test project:** `npm run setup` in `supabase/test-project`. **Real project:** only after the owner's approval, together
with the other missing migrations ([steps](STEPS-3-7.md#apply-and-undo)). The app needs the migration only for the button
"Delete My Account".

**Undo:** [account-deletion.sql](../supabase/undo/account-deletion.sql), before `steps-3-7.sql`. Accounts that were
deleted stay deleted.

## Tests

`npm test` and `npm run test:steps` in `supabase/local-test`. The first searches every table for the number, name and
texts of the deleted person.
