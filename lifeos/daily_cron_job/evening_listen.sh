#!/usr/bin/env bash
export DISPLAY=:0
export XAUTHORITY=/home/saksham/.Xauthority
export XDG_RUNTIME_DIR="/run/user/$(id -u)"
export DBUS_SESSION_BUS_ADDRESS="unix:path=/run/user/$(id -u)/bus"
/usr/bin/vlc --play-and-exit \
  "/media/saksham/80645C95645C9030/listen/HANUMAN_CHALISA_x11.mp4" \
  "/media/saksham/80645C95645C9030/listen/manifest_7_nov_2026.mp3"
