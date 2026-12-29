# Login tests

These tests run the whole login on this computer: the real Supabase Auth server with the settings from
`../../config.jsonc`, our `send-sms` function and our migrations. A stand-in takes the place of MSG91, so no SMS is
sent and nothing here proves that real SMS works. No Supabase project is involved.

```bash
cd supabase/local-test
npm install          # the first time
cd login
npm install          # the first time. Gets Deno, which runs the function
npm test             # both files, in less than a minute
```

| File | Checks | What it tests |
|---|---|---|
| `customers.mjs` | 44 | Sign-up, OTP, password, sessions, forgotten password, a stranger using someone's number, limits |
| `admins.mjs` | 34 | The second sign-in step of an admin, and what a thief with the admin's number can do |

The other files are shared: `server.mjs` starts everything, `send-sms.ts` runs the function with the stand-in, and
`checks.mjs` counts the checks.

## The Auth server

The program is in `tools/`, which Git ignores. It is needed again only on another computer, or when Supabase uses a
newer version. The tests use 2.200.0, the version of our two projects on 29 December 2026.

Supabase does not publish it for Windows. The one here was built from the
[source of 2.200.0](https://github.com/supabase/auth/archive/refs/tags/v2.200.0.tar.gz) with Go 1.27.5:

1. In `cmd/serve_cmd.go`, replace the whole block that starts with `lc := net.ListenConfig{` by the line
   `lc := net.ListenConfig{}`, and remove the imports `syscall` and `golang.org/x/sys/unix`. Windows does not have the
   option that this block sets.
2. Run `go build -o auth-server.exe .` with the environment variable `CGO_ENABLED=0`.
3. Copy `auth-server.exe` into `tools/`, and the folder `migrations` as `tools/auth-migrations`.

For Linux, and for a Mac with an Apple chip, the
[release page](https://github.com/supabase/auth/releases/tag/v2.200.0) has the finished program. Name it
`tools/auth-server`. The tests have only been run on Windows.
