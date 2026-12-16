#!/bin/sh
# Phase 7: every page in F, desktop + mobile. Read-only; clicks only toggle local UI on preview routes.
cd "$(dirname "$0")"
s() { python3 shoot.py "full-F-$1" "$2?design=F" uk ${3:+"$3"} ${4:+"$4"} >/dev/null 2>&1 || echo "FAIL $1"; }
s home /design-preview/home
s queue /design-preview/queue
s login /design-preview/login
python3 shoot.py full-F-login-code "/design-preview/login?step=code&design=F" >/dev/null 2>&1 || echo "FAIL login-code"
s application /design-preview/application
s song-finder /design-preview/picker
s my-votes /design-preview/votes
s profile /design-preview/profile
s public-profile /design-preview/public-profile
s karaoke /design-preview/karaoke
s karaoke-settings /design-preview/karaoke --click=Налаштування
s karaoke-timings /design-preview/karaoke --click=Налаштування "--click=Редагувати таймінги"
s lyrics-paste /design-preview/lyrics
s admin-dashboard /design-preview/admin/dashboard
s admin-event /design-preview/admin/event
s admin-queue /design-preview/admin/queue
s admin-applications /design-preview/admin/applications
s admin-application-form /design-preview/admin/application
s admin-users /design-preview/admin/users
s admin-user /design-preview/admin/user
s admin-media /design-preview/admin/media
s admin-voting /design-preview/admin/voting
s admin-voting-votes /design-preview/admin/voting "--click=Показати голоси"
s admin-logs /design-preview/admin/logs
s admin-stage /design-preview/stage
s admin-mixer /design-preview/mixer
s admin-output /design-preview/admin/output
s stage-window /design-preview/stage-window
for d in F; do
  python3 shoot.py home-$d "/design-preview/home?design=$d" >/dev/null
  python3 shoot.py queue-$d "/design-preview/queue?design=$d" >/dev/null
  python3 shoot.py vote-open-$d "/design-preview/queue?design=$d" --click=Оцінити >/dev/null
  python3 shoot.py your-turn-$d "/design-preview/queue?design=$d&turn=1" --viewport >/dev/null
  python3 shoot.py stage-window-$d "/design-preview/stage-window?design=$d" >/dev/null
  python3 shoot.py mixer-$d "/design-preview/mixer?design=$d" >/dev/null
done
echo done
