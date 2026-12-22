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

## Current state (2026-12-21)
- **Production (`main`)** has Karaoke Mode v2, the live stage (LiveKit), solo-only applications, the admin-only leaderboard and the "My votes" fix (PRs #5–#7 merged).
- **Design redesign "F"** (retro 2000s silver media player) is on branch **`design-refresh`**. It is NOT approved for production.
  - Look:
    - brushed aluminium chassis with classic bevels;
    - recessed wells;
    - teal backlit LCD in the Handjet font, used ONLY on displays and titlebars;
    - hardware keys, metal knobs, amber VU meters;
    - the queue as a playlist.
  - References: `design/refs/` (reference 1, the silver player with knobs, is the main one).
  - The design lives in `src/styles/tokens.css` (`[data-design="F"]`), `src/styles/directions.css` and `src/components/player/*`.
  - Test build: `src/app/layout.tsx` sets `data-design="F"` site-wide.
  - Fake-data previews of every screen: `/design-preview` (scaffolding — **must be removed before shipping**, together with the unused directions A–E and `design/`).
  - The WCAG 2.1 AA audit passes: 0 axe violations, 44px touch targets on mobile. The audit script: `design/scripts/audit.py` (needs `npm i axe-core` next to it and the app on localhost:3100).
  - **Do not ship the design until the owner says «дизайн сайту».** Shipping plan:
    1. clean up the scaffolding;
    2. deploy to the test domain;
    3. get the owner's OK;
    4. merge to `main`.
- Figma design-system file (tokens + hardware components): https://www.figma.com/design/zgF8F6grO5ojsndb17Nyus (Starter plan: 3 pages max).
- The design skill "unslop" (CC BY 4.0, Damir Sokolovsky @heydamir) was used for the craft rules.

## Open ideas, not started
- **Lyrics sync v2:** the participant uploads an MP3.
  - Demucs separates vocals and instrumental, so you get "with voice" and "minus" from one file.
  - Forced alignment then gives word-level timing.
  - Cost about $0.05 per song via Replicate. It needs `REPLICATE_API_TOKEN` and a prototype on 2–3 songs first.
- A Discord bot that relays the stage into a voice channel. It needs an always-on server (~$5/month).
- **Known bug:** in LyricsView, if playback pauses exactly at a line start, the word fill for that line isn't drawn until the clock moves.

## Commands
`npm run dev` · `npm run build` · `npx tsc --noEmit` · `npm run lint` · `npx vitest run`
