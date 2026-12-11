#!/usr/bin/env python3
"""Evening listen: play the Hanuman Chalisa video + manifest audio via VLC.

Runs from cron (env stripped), so the X session / PulseAudio env has to be
set explicitly before VLC can talk to the sound server and the display.
"""

import os
import subprocess

FILES = [
    "/media/saksham/80645C95645C9030/listen/HANUMAN_CHALISA_x11.mp4",
    "/media/saksham/80645C95645C9030/listen/manifest_7_nov_2026.mp3",
]

ENV = dict(os.environ)
ENV["DISPLAY"] = ":0"
ENV["XAUTHORITY"] = "/home/saksham/.Xauthority"
ENV["XDG_RUNTIME_DIR"] = f"/run/user/{os.getuid()}"
ENV["DBUS_SESSION_BUS_ADDRESS"] = f"unix:path=/run/user/{os.getuid()}/bus"


def main():
    subprocess.Popen(
        ["/usr/bin/vlc", "--play-and-exit", *FILES],
        env=ENV,
        start_new_session=True,
    )


if __name__ == "__main__":
    main()
