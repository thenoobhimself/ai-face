"""Windows: print the webcam and microphone names to put in VIDEO_SOURCE (DirectShow).

  python scripts/list_devices.py
"""
from __future__ import annotations

import shutil
import subprocess
import sys

if sys.platform != "win32":
    sys.exit("Windows only (Linux: ls /dev/video*, arecord -l)")

ffmpeg = shutil.which("ffmpeg")
if ffmpeg:
    out = subprocess.run([ffmpeg, "-hide_banner", "-list_devices", "true", "-f", "dshow", "-i", "dummy"],
                         capture_output=True, text=True, errors="replace").stderr
    print(out)
else:
    import sounddevice as sd

    print("ffmpeg not found: microphones from sounddevice (webcam is usually 'Integrated Camera'):")
    for device in sd.query_devices():
        if device["max_input_channels"] > 0:
            print("  audio:", device["name"])
print('\nExample: VIDEO_FORMAT=dshow  VIDEO_SOURCE=video=<camera name>:audio=<microphone name>')
