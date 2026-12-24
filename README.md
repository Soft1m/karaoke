# Karaoke Community Platform

Website for community karaoke events held in Discord: sign-up with Email OTP, song applications, a live performance queue and a karaoke stage, plus an admin panel. There is no voting on the site.

**Stack:** Next.js 15 (App Router) · TypeScript · Tailwind CSS v4 · Supabase (Postgres + RLS, Auth, Realtime) · Vercel.
Architecture and decisions: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Status

| Phase | Scope | State |
|---|---|---|
| 1 | Foundation: schema + RLS, Email OTP, profiles, i18n (EN/UK), design tokens, admin gate | ✅ done |
| 2 | Event config, applications, realtime queue, admin queue control | ✅ done |
| 3 | Voting and leaderboard | removed from the site (database tables kept) |
| 4 | Admin panel: users & roles, applications, media, activity log, account deletion job (CSV export dropped by request) | ✅ done |
| 5 | Karaoke Mode: YouTube player + auto-synced lyrics from LRCLIB, timing nudge, "video already has lyrics" mode, manual tap-sync editor | ✅ first version |

## Local development

```bash
npm install
cp .env.example .env.local   # fill in the publishable key
npm run dev                   # http://localhost:3000
npm test                      # unit tests (Vitest)
npm run typecheck && npm run lint
```

## Environment variables

| Variable | Where | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | browser + server | Supabase → Project Settings → API |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | browser + server | `sb_publishable_…` key (safe to expose; RLS protects data) |
| `YOUTUBE_API_KEY` | server only | YouTube Data API v3 key for karaoke-track search (optional; ~100 searches/day, results cached 7 days) |
| `SUPABASE_SERVICE_ROLE_KEY` | server only | Not used until Phase 4. Never prefix with `NEXT_PUBLIC_`. |

## Supabase setup (one-time, in the dashboard)

1. **Email template with a code.** Authentication → Emails → *Magic Link* template: include the code, e.g.
   ```html
   <h2>Your login code</h2>
   <p>Enter this code on the site: <strong style="font-size:24px">{{ .Token }}</strong></p>
   <p>Or <a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email">log in with one click</a>.</p>
   ```
2. **URL configuration.** Authentication → URL Configuration: set *Site URL* to the production domain and add `https://*-tburbelo-5372.vercel.app/**` and `http://localhost:3000/**` to *Redirect URLs*.
3. **SMTP — configured with Brevo** (`smtp-relay.brevo.com:587`). Templates can only be edited with custom SMTP. In Brevo, *Security → Authorized IPs* blocking must stay **off**, otherwise sends fail with `525 5.7.1 Unauthorized IP address`. Both *Confirm signup* and *Magic Link* templates contain `{{ .Token }}` and `{{ .ConfirmationURL }}`.
4. **Rate limits.** Authentication → Rate Limits: keep OTP limits on (defaults are fine).

## Database

Migrations live in `supabase/migrations/` and are applied in order (already applied to the `Karaoke Project`).
SQL tests (each runs in a transaction and rolls back): `supabase/tests/rls_phase1.sql`, `queue_phase2.sql`, `voting_phase3.sql`, `admin_phase4.sql` — run them in the SQL editor.
`supabase/seed.sql` is for local development only.

### First administrator

Log in once with your email, then run in the SQL editor:

```sql
update public.profiles set role = 'admin'
where id = (select id from auth.users where email = 'you@example.com');
```

Further admins: Admin → Users → open the person → **Make admin** (they must have logged in once). Admins never see email addresses in the app.

### Account deletion

Users request deletion on *My profile*. A daily `pg_cron` job (`process-account-deletions`, 03:23 UTC) deletes accounts 7 days after the request; admins can also delete immediately (Admin → Users). Names in past performances are replaced with "Deleted user"; votes and scores are kept anonymously.

## Karaoke Mode

`/karaoke/[performanceId]` — open to the performers of that song and admins.

- The track plays in an embedded YouTube player; **the player is the timing reference** (no Discord sync is claimed). Performers share this tab with sound in Discord.
- Lyrics are fetched automatically from **LRCLIB** (`lrclib.net`, free, no key; crowd-sourced and **not licensed** — accepted by the organizers) and stored in `lyrics` / `lyrics_lines` / `lyrics_words`.
- "Earlier / Later" nudges the timing (saved per song) when a karaoke/minus track has a different intro than the original.
- **Tempo:** press 🎯 on a line early in the song and again near the end — the site solves `lyrics = rate × track + offset`, fixing steady drift.
- **Track search** (needs `YOUTUBE_API_KEY`): karaoke videos with lyrics on screen, or tracks with the same length as the lyrics' recording (✅ = timings match).
- Manual editor: typed times (mm:ss.xx), ±0.1 s, "set from player", option to shift all following lines.
- Fallbacks: "The video already shows lyrics" (karaoke video shown large) and a manual editor with tap-to-sync (`/karaoke/[id]/lyrics`).

## Security model (short)

- Email lives only in `auth.users`; `profiles` has no email/password columns.
- Every query runs with the user's JWT → RLS applies everywhere. No service-role key in the app.
- Role/status changes, queue fields and application status are protected by DB triggers, not only by the UI.
- Private contact info is a separate table, readable only by its owner, admins, or everyone if the owner opts in.
- Internal helper functions live in a non-exposed `private` schema.

## Lyric auto-sync (AI)

The karaoke screen's settings can fit lyric timings to an audio file the performer or admin picks. It runs in the browser
(`public/align/`); the file is not uploaded. Works with English, Ukrainian and Russian lyrics. `npm run dev` / `npm run build` fetch the models (~68 MB and ~132 MB, not in git).

Speech models: NVIDIA NeMo `stt_en_conformer_ctc` and the multilingual FastConformer CTC (CC-BY-4.0), ONNX export from
[sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx). Runtime: onnxruntime-web (MIT).
