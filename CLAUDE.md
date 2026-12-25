# Karaoke Community Platform — context for Claude Code

This file carries over the context of the original chat where the project was built (Dec 2026).
Read it fully before doing anything. The owner speaks **Ukrainian** — always answer in Ukrainian.

## What this is
A site for a month-long online karaoke contest that runs in Discord. The current event is "Голос Лумобота 2026" (starts 10 Jan 2027).
Members log in by email code, submit a **solo** song application, and follow the realtime queue. **Karaoke only:** voting and the leaderboard were removed (owner, 2026-12-24).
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
- A member can enter **two songs** per event (owner, 2026-12-25). `save_application` + the `performances_z_application_limit` trigger enforce it; a sung song keeps its place. The old `save_my_application` RPC is only for the previous release and can be dropped later.
- The karaoke screen has a full-screen lyrics view with the Winamp background (`components/karaoke/theater.tsx`); it is the same element the broadcast is cropped from, so never move or re-mount the player.
- **No voting and no rating on the site.** The voting tables and RPCs are still in the database (old data kept); no UI uses them.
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
  - AI lyric auto-sync with word-level timing: English, Ukrainian and Russian. The singer picks the MP3 on the karaoke screen; CTC models run in the browser (`public/align/*`, fetched at build by `scripts/fetch-align-assets.mjs`; the Cyrillic one is a 130 MB one-time download).
- The design preview pages, `design/` screenshots and scripts, and the local-dev login bypass were removed at release (they are in the history of `design-refresh`).
- `20261222120000_vote_lock_queue_reset_one_attempt.sql` was applied on 24 Dec 2026: a cancelled or rejected application gives up the next/performing slot, and "one attempt per member" is enforced in the database.
- Test and production share one database.
- Figma design-system file: https://www.figma.com/design/zgF8F6grO5ojsndb17Nyus

## Open items
- `performances.additional_notes` is private: `20261225020000_private_organizer_notes.sql` is applied right after the `bugs-and-speed` release (check the migration list) and the app reads notes through `performance_notes()`. A new column on `performances` must be added to that migration's select grant.
- Production still has 2 test performances; the start time is 10 Jan 2027 15:21 Kyiv (owner has not changed it).
- Not verified: YouTube playback, live queue updates in two browsers, iPhone/Safari, Ukrainian sync on a real sung song, load on production, a full rehearsal into Discord.
- YouTube search: 100 `search.list` calls a day, the site uses 2 per song. Results are not stored in the database.
- Idea: a Discord bot that relays the stage into a voice channel (needs an always-on server, ~$5/month).

## Commands
`npm run dev` · `npm run build` · `npx tsc --noEmit` · `npm run lint` · `npx vitest run`
