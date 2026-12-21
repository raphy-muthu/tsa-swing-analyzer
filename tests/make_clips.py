"""Build the end-to-end test clips in tests/.clips/ (not in git).

Real swings: Troy's swing (sessions/2026-11-21_3d/clips/troygolf.mp4) and GolfDB tour swings
(data/clips/<id>.mp4, labeled event frames in data/manifest.csv). Everything else is made from
Troy's swing with ffmpeg, to copy what a phone can hand the app: a left-hander, no sound, an
iPhone HEVC .mov, a portrait video stored rotated, low resolution, 30 fps, clips cut at either end, a long
wait before the swing, two swings in one clip, nobody in frame, and a broken file.

    python tests/make_clips.py          # skips clips that already exist
"""

import os
import subprocess
import sys

import imageio_ffmpeg

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "tests", ".clips")
TROY = os.path.join(ROOT, "sessions", "2026-11-21_3d", "clips", "troygolf.mp4")
FF = imageio_ffmpeg.get_ffmpeg_exe()

# name -> ffmpeg args after "-i troy" (None = special case below)
FROM_TROY = {
    "troy_mirror.mp4": ["-vf", "hflip", "-c:a", "copy"],
    "troy_mute.mp4": ["-an"],
    "troy_hevc.mov": ["-c:v", "libx265", "-tag:v", "hvc1", "-crf", "24", "-c:a", "aac"],
    "troy_240p.mp4": ["-vf", "scale=-2:240", "-c:a", "copy"],
    "troy_30fps.mp4": ["-vf", "fps=30", "-c:a", "copy"],
    "troy_cutstart.mp4": ["-ss", "3.45", "-c:v", "libx264", "-c:a", "aac"],  # starts mid-backswing
    "troy_cutend.mp4": ["-t", "4.18", "-c:v", "libx264", "-c:a", "aac"],  # stops right at impact
    "troy_longwait.mp4": ["-vf", "tpad=start_duration=20:start_mode=clone", "-af", "adelay=20000:all=1"],
}


def ff(*args):
    """Run ffmpeg quietly; stop with its error message if it fails."""
    r = subprocess.run(
        [FF, "-hide_banner", "-loglevel", "error", "-y", *args], capture_output=True, text=True
    )
    if r.returncode:
        sys.exit(f"ffmpeg failed: {' '.join(args)}\n{r.stderr}")


def main():
    """Make every test clip that doesn't exist yet."""
    os.makedirs(OUT, exist_ok=True)
    if not os.path.exists(TROY):
        sys.exit(f"Missing {TROY}")
    out = lambda n: os.path.join(OUT, n)
    for name, args in FROM_TROY.items():
        if not os.path.exists(out(name)):
            ff("-i", TROY, *args, out(name))
    if not os.path.exists(out("troy_double.mp4")):  # two swings in one clip
        ff(
            "-i",
            TROY,
            "-i",
            TROY,
            "-filter_complex",
            "[0:v][0:a][1:v][1:a]concat=n=2:v=1:a=1[v][a]",
            "-map",
            "[v]",
            "-map",
            "[a]",
            out("troy_double.mp4"),
        )
    if not os.path.exists(out("troy_portrait.mp4")):  # iPhone portrait: pixels stored sideways
        tmp = out("_transposed.mp4")
        ff("-i", TROY, "-vf", "transpose=1", "-c:a", "copy", tmp)  # content turned 90° clockwise
        ff(
            "-display_rotation:v:0", "90", "-i", tmp, "-c", "copy", out("troy_portrait.mp4")
        )  # player turns it back
        os.remove(tmp)
    if not os.path.exists(out("nobody.mp4")):  # empty range bay, with a click
        ff(
            "-f",
            "lavfi",
            "-i",
            "color=c=0x3a5a3a:s=640x360:r=120:d=5",
            "-f",
            "lavfi",
            "-i",
            "sine=frequency=2000:duration=0.02,apad=whole_dur=5",
            "-shortest",
            "-c:v",
            "libx264",
            out("nobody.mp4"),
        )
    if not os.path.exists(out("broken.mov")):
        open(out("broken.mov"), "wb").write(os.urandom(300_000))
    print("\n".join(sorted(os.listdir(OUT))))


if __name__ == "__main__":
    main()
