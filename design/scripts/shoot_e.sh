#!/bin/sh
# Phase 3 (player hardware direction): E1 and E2, desktop + mobile. Read-only; the only click opens
# the vote picker on the fake-data preview (local state).
cd "$(dirname "$0")"
for d in ${@:-E1 E2}; do
  python3 shoot.py home-$d "/design-preview/home?design=$d"
  python3 shoot.py queue-$d "/design-preview/queue?design=$d"
  python3 shoot.py vote-open-$d "/design-preview/queue?design=$d" --click=Оцінити
  python3 shoot.py your-turn-$d "/design-preview/queue?design=$d&turn=1" --viewport
  python3 shoot.py stage-window-$d "/design-preview/stage-window?design=$d"
  python3 shoot.py mixer-$d "/design-preview/mixer?design=$d"
done
