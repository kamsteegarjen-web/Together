# Together — Our Next Chapter

A private, invitation-only app for two equal partners: a roadmap to living together, shared and personal ambitions (90 days / 1 year / 5 years), finances and financial independence, check-ins and appreciation, health habits, private journals, a shared calendar and decisions that need both partners' approval. Each partner can choose English, Russian or Dutch.

## Architecture

| Layer | Choice |
|---|---|
| Frontend | React 19 + TypeScript, built with Vite into a static installable PWA |
| Backend | Supabase: PostgreSQL, Auth (email one-time code / magic link), Realtime |
| Security | All authorisation is enforced in the database by row-level security (RLS). The browser only has the public anon key. |
| Hosting | Vercel (`vercel.json`) or Netlify (`netlify.toml`). Both set strict security headers (CSP, HSTS, no framing). |

There are no servers to run. The browser talks directly to Supabase, and Supabase checks every request against the policies in `supabase/migrations/`.

## Privacy model

| Data | Who can read | Who can change |
|---|---|---|
| Roadmap, calendar, budget, balances, shared vision | both | both |
| Joint ambitions | both | both |
| Personal ambitions | both (or only the owner if marked private) | owner only |
| Appreciations | both | author only |
| Check-ins | author, plus the partner when "share" is on (default on) | author only |
| Health logs | author, plus the partner when shared (default off) | author only |
| Journal entries | **author only**, unless the author explicitly shares an entry | author only |
| Decisions | both; status becomes *approved* only when both approve the exact wording | both edit (editing resets approvals); the status itself is set by the database |
| Anyone else (including other Supabase users) | nothing | nothing |

## One-time setup (Claude does this once the Supabase connector is authorised)

1. Create a Supabase project in an EU region.
2. Apply `supabase/migrations/20261213000000_together_schema.sql`.
3. Run once, using your real email addresses:
   ```sql
   select public.bootstrap_household('arjen@…','Arjen','nl','lyudmila@…','Lyudmila','ru');
   ```
4. Auth settings: disable anonymous sign-ins. Set the Site URL and redirect URL to the hosted address. Add `{{ .Token }}` to the Magic Link email template so the email also contains the 6-digit code. This matters on iPhone, where an installed app cannot receive magic links.
5. Email delivery: Supabase's built-in mailer only sends to members of your Supabase organisation and is rate-limited. Either invite Lyudmila's address to the Supabase organisation or configure custom SMTP (for example Resend or Postmark).
6. Hosting: set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as environment variables, then deploy. **Never** set the `service_role` / secret key anywhere in the frontend or the host.

## Backups and data rights

- **In-app:** Settings → *Download my data* exports everything you can see as JSON. *Delete my account* permanently removes your login and all personal data. Shared plans stay for your partner, and the household is removed when the last member leaves.
- **Platform:** Supabase Pro includes daily backups (point-in-time recovery is optional). On the free plan, use the in-app export regularly, or add a scheduled `pg_dump`.

## Tests

- `sh supabase/tests/run.sh` (needs a local PostgreSQL) runs 58 security tests: invite-only sign-up, account isolation, private journals, equal permissions, dual approval, optimistic concurrency, export and deletion.
- `node test/build-mock.mjs`, then serve `test/out` on port 8765 (e.g. `python3 -m http.server 8765 -d test/out`) and run `NODE_PATH=$(npm root -g) node test/e2e.mjs`; it a two-browser UI test against a simulated backend: live sync, conflicts, privacy, languages and mobile layout.

## Development

```
npm install
cp .env.example .env.local   # fill in the project URL and anon key
npm run dev
```
