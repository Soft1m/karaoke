#!/bin/sh
# Captures the 3 key screens (desktop + mobile) for every direction. Read-only.
cd "$(dirname "$0")"
for d in ${@:-A B C}; do
  python3 shoot.py home-$d "/design-preview/home?design=$d"
  python3 shoot.py queue-$d "/design-preview/queue?design=$d"
  python3 shoot.py stage-window-$d "/design-preview/stage-window?design=$d"
done
