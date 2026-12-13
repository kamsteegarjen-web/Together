# Handover — Milestone 1: application built and tested locally (not yet deployed)

**Date:** 13 December 2026 · **Prepared for:** product & QA review (ChatGPT)

## 1. Completed functionality

| # | Requirement | Status | Where |
|---|---|---|---|
| 1 | Shared dashboard, personal + joint ambitions | Done | `pages/Today.tsx`, `pages/Goals.tsx` |
| 2 | Roadmap: housing, relocation, residence, family, work | Done, with 7 optional starter steps in the user's own language | `pages/Roadmap.tsx` |
| 3 | Budget, savings, investments, financial independence | Done: monthly overview, emergency-reserve months, net worth, FI target (adjustable multiplier, default 25×) | `pages/Money.tsx` |
| 4 | Check-ins, appreciation, communication | Done: 5-area check-in (share toggle), appreciation wall, conversation starters | `pages/Together.tsx` |
| 5 | Exercise, nutrition, sleep | Done: daily log (private by default), 14-day personal summary | `pages/Health.tsx` |
| 6 | Mental wellbeing, private journals | Done: author-only, optional per-entry sharing, mood | `pages/Journal.tsx` |
| 7 | Shared calendar, commitments, milestones | Done: visits / milestones / commitments / events, .ics export to phone calendars | `pages/Calendar.tsx` |
| 8 | Joint decisions requiring both partners | Done, enforced by the database | `pages/Decisions.tsx`, SQL `recompute_decision` |
| 9 | 90-day, 1-year, 5-year objectives | Done | `pages/Goals.tsx` |
| 10 | EN / RU / NL, independent per user | Done: stored per profile, about 230 strings × 3 languages | `lib/dictionary.ts` |
| — | Invitation-only registration | Done: a database trigger rejects any email that wasn't invited, with a maximum of 2 members | SQL `handle_new_user` |
| — | Real-time two-way sync | Done: Supabase Realtime plus a catch-up refresh on reconnect, on focus and every 60 s | `lib/store.tsx` |
| — | Simultaneous editing | Optimistic concurrency: every row has a `version`, and a stale save is rejected with a clear message and the latest version is shown | `lib/store.tsx`, SQL `touch_row` |
| — | Export / account deletion | Done (JSON export of everything visible to the user; full self-service deletion) | SQL `export_my_data`, `delete_my_account` |
| — | PWA | Manifest, icons (incl. maskable / Apple), service worker that caches the app shell only, never personal data | `public/` |
| — | No secrets in the frontend | Only the public URL and anon key; the CSP limits connections to `*.supabase.co` | `src/lib/supabase.ts`, `vercel.json` |

Anti-gamification choices: no scores, streaks, points or comparisons between partners. Progress is shown only for shared items ("3 of 7 steps taken"), and the health summaries are personal only. Copy stresses voluntary sharing ("Each person decides what to share"). Goal statuses include "Let go" as a neutral, valid outcome.

## 2. Key technical decisions

1. **Vite + React SPA instead of Next.js.** Every request goes directly from the browser to Supabase under RLS, so there is no server code to secure. The brief allowed React. This also removes server-side secrets entirely.
2. **Security lives in PostgreSQL, not the UI.** RLS policies, column-level privileges (for example, `decisions.status` cannot be written by clients), immutable ownership columns, and `SECURITY DEFINER` functions with a fixed `search_path`.
3. **Dual approval tied to exact wording.** Editing a proposal's title or details deletes both responses, so agreement can never be carried over to changed text.
4. **Sign-in by email one-time code plus magic link.** Codes work inside an installed iPhone PWA, where magic links open Safari instead.
5. **Self-hosted fonts** (Fontsource), so no requests go to Google and the strict CSP can stay in place.

## 3. Test results

**Database security, 58/58 passed** (real PostgreSQL 16 with a stand-in for Supabase's auth schema; `supabase/tests/`):
uninvited sign-up rejected · third account rejected · anonymous users have no access to tables or functions · partner cannot read a private journal, edit or delete a shared one, or see unshared health logs or check-ins · private personal goals hidden; partner's personal goals read-only · joint items editable by both · no writes to another household · no assigning outsiders · stale concurrent update affects 0 rows · decision stays open with one approval, becomes approved with two, cannot be approved on the partner's behalf, resets when the wording changes, cannot be deleted once approved · outsider in another household sees and changes nothing · export respects privacy · deletion removes the login and private data but keeps shared plans for the partner.

**UI, 16/16 passed** (two browser tabs, one per partner, against a simulated backend; `test/e2e.mjs`):
friendly refusal for an uninvited email · Arjen in Dutch and Lyudmila in Russian at the same time · roadmap seeded by one partner appears live for the other · a checkbox change syncs live · a simultaneous edit is detected and not silently overwritten · journal privacy holds in the UI · decision approved only after both agree, synced live · budget arithmetic · a language change affects only that user · no horizontal overflow at 390 px phone width · no runtime errors.

## 4. Outstanding issues and limitations

| Item | Impact | Next step |
|---|---|---|
| **Not deployed; no hosted URL yet** | Blocking | The user connects Supabase; Claude then creates the project, applies the migration and deploys |
| Production `vite build` and `tsc` not yet run (this workspace has no npm access) | Possible compile or type errors surface on first build | The first hosted build runs them; fix-forward if needed |
| Realtime has not been tested against live Supabase | Sync was verified only against the simulated backend | Repeat the two-device test after deployment |
| Supabase's default mailer only sends to organisation members and is rate-limited | Lyudmila may not receive her code | Add her to the Supabase organisation or configure SMTP (Resend) |
| A partner un-sharing an entry: the other device hides it on the next refresh (≤ 60 s or on focus), not instantly | Minor | Acceptable, or add a broadcast message later |
| Realtime DELETE events carry only the row id | No content leaks | None |
| Free-plan backups | No automatic platform backups | Supabase Pro, or scheduled exports |
| Russian verb forms use "(а)" for gender neutrality | Cosmetic | Could add a per-user grammatical-gender setting |

## 5. Deployment status

- **Code:** complete; configuration for Vercel (`vercel.json`) and Netlify (`netlify.toml`) included.
- **Supabase:** project `together-next-chapter` (ref `ivjpyrwhypmhmyzuzbxt`, eu-central-1 Frankfurt) created; schema + RLS applied (2 migrations); Realtime enabled on 13 tables; security advisor run and trigger-function warnings fixed. **Live RLS test on the real database: 13/13 passed** (uninvited sign-up rejected, journal privacy, dual approval, status not client-writable, outsider isolation, anon denied) — run inside a rolled-back transaction, database confirmed empty afterwards. Public URL and publishable key are in `.env.production`.
- **Netlify:** site `together-next-chapter` created; first upload blocked by this workspace's network allowlist (needs `mcp.netlify.com` + npm registry). Site currently has Netlify team-login protection on, which must be switched off for Lyudmila.
- **Hosting:** the Vercel connector is read-only and cannot deploy. The Netlify connector is authorised. Options: (a) Claude deploys to Netlify, or (b) the user pushes the code to GitHub and clicks "Import" in Vercel.

## 6. Suggested QA focus for the next milestone

Cross-device sync on a real iPhone and an Android phone; sign-in from the installed PWA; Russian and Dutch copy review by native speakers; checking the privacy model with both real accounts.
