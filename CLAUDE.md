# Karaoke Community Platform — context for Claude Code

This file carries over the context of the original chat where the project was built (Dec 2026).
Read it fully before doing anything. The owner speaks **Ukrainian** — always answer in Ukrainian.

## What this is
A site for a month-long online karaoke contest that runs in Discord. The current event is "Голос Лумобота 2026" (starts 10 Jan 2027).
Members log in by email code, submit a **solo** song application, follow the realtime queue and rate finished performances from 1 to 10.
Performers sing on a "Karaoke Mode" screen and "Go live" to an admin "Stage", which is broadcast to Discord.
The site is in English and Ukrainian.

## Stack
- Next.js 15 (App Router), TypeScript, Tailwind v4 (tokens in `src/styles/tokens.css`), Zod, @dnd-kit, Vitest.
- Supabase project `dhwikpenupvayndseqat`:
  - Postgres with RLS on every table; helper functions live in the `private` schema;
  - guard triggers that check the `app.bypass_guard` setting;
  - SECURITY DEFINER RPCs and an audit trigger;
  - pg_cron for the 7-day account deletion;
  - Realtime `postgres_changes` → `router.refresh()`.
- Vercel project `karaoke` (team `tburbelo-5372`), region dub1.
  - Production: https://karaokeevent.vercel.app (old: karaoke-sepia-two.vercel.app).
  - Test domain https://karaokeevent-test.vercel.app → branch `live-stage`.
  - Vercel Authentication on previews is OFF (owner's request).
- GitHub: `Soft1m/karaoke`. `main` = production (auto-deploys).
- Email: Brevo SMTP configured in Supabase Auth. Templates use `{{ .Token }}` (code) and `{{ .ConfirmationURL }}`.
- Karaoke:
  - LRCLIB lyrics (unlicensed, accepted by the owner). Timing model: lyrics = rate × track + offset.
  - YouTube IFrame player; YouTube Data API v3 search (env `YOUTUBE_API_KEY`).
- Live stage: LiveKit Cloud, free Build tier (env `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`).
  - The performer sends unmixed voice + music + a tab picture; the host mixes them locally with their own saved settings.
  - Noise gate as an AudioWorklet.
  - There is a pop-out stage window for Discord Go Live.
- Env vars live in Vercel only. **Never ask the owner to paste secrets in chat.** Never commit `.env.local`.

## Owner decisions (keep)
- Applications are auto-approved. **Solo only** (duet and group were removed).
- Votes are 1–10. The ranking is by **total points**.
  - The leaderboard and all results are **admin-only**, enforced in the UI and by RLS.
  - There is no average rating.
  - Ties: performers with the same total points share the place; if several share first place, all of them are winners (owner, 2026-12-22).
- "My votes" is personal: each user sees only their own ratings.
- No CSV export. Account deletion has a 7-day grace period.
- Hosting is free tier; the site lives for about a month. Budget for paid services: up to $100 in total. Ask before any subscription.
- Admins:
  - duckpepe1@gmail.com;
  - Olegdfd12@gmail.com (to be promoted once he logs in);
  - other admins can be promoted in Admin → Users.

## Working rules (important)
- **Merge PRs only when the owner explicitly says so** ("зливай PR N"). Commit and push to feature branches only.
- Destructive Supabase migrations need the owner's approval.
- Commit trailer: `Co-Authored-By: Claude <noreply@anthropic.com>`.
- Before writing to the DB, test RLS changes with SQL tests (`supabase/tests/*.sql` run inside BEGIN … ROLLBACK).

## Current state (2026-12-24)
- **Production (`main`)** has everything, released 2026-12-24 at the owner's request:
  - design "F" (retro 2000s silver media player; `src/styles/tokens.css` `[data-design="F"]`, `src/styles/directions.css`, `src/components/player/*`), admin theme, sound check, noise suppression choice (Off / Standard / Krisp);
  - AI lyric auto-sync with word-level timing (English only). The singer picks the MP3 on the karaoke screen; a CTC model runs in the browser (`public/align/*`, model fetched at build by `scripts/fetch-align-assets.mjs`).
- The design preview pages, `design/` screenshots and scripts, and the local-dev login bypass were removed at release (they are in the history of `design-refresh`).
- **Not applied yet:** `supabase/migrations/20261222120000_vote_lock_queue_reset_one_attempt.sql` (needs the owner's approval). Until then "one attempt per member" is enforced in the UI only.
- Test and production share one database.
- Figma design-system file: https://www.figma.com/design/zgF8F6grO5ojsndb17Nyus

## Open ideas, not started
- Multilingual alignment model for Ukrainian songs (needs a test song).
- A Discord bot that relays the stage into a voice channel. It needs an always-on server (~$5/month).
- **Known bug:** in LyricsView, if playback pauses exactly at a line start, the word fill for that line isn't drawn until the clock moves.

## Commands
`npm run dev` · `npm run build` · `npx tsc --noEmit` · `npm run lint` · `npx vitest run`
