#!/usr/bin/env python3
"""Encode decoded HNM frame folders (from tools/hnm.py) into MP4 files.

Frame rate is not stored in the HNM files read so far. Where a clip has audio,
fps = frames / (audio_bytes / 11111); otherwise DEFAULT_FPS is used.
Output is nearest-neighbour upscaled 3x to keep pixels crisp.

Usage: python3 -I tools/make_videos.py <video_dir> <out_dir>
"""
import os
import subprocess
import sys
import wave

DEFAULT_FPS = 12.0


def main(vdir, odir):
    os.makedirs(odir, exist_ok=True)
    for name in sorted(os.listdir(vdir)):
        d = os.path.join(vdir, name)
        if not os.path.isdir(d):
            continue
        frames = len([f for f in os.listdir(d) if f.startswith("frame_")])
        wav = os.path.join(d, "audio.wav")
        fps = DEFAULT_FPS
        cmd = ["ffmpeg", "-y", "-loglevel", "error"]
        if os.path.exists(wav):
            with wave.open(wav) as w:
                secs = w.getnframes() / w.getframerate()
            fps = frames / secs
        cmd += ["-framerate", f"{fps:.4f}", "-i", os.path.join(d, "frame_%04d.png")]
        if os.path.exists(wav):
            cmd += ["-i", wav]
        cmd += ["-vf", "scale=960:600:flags=neighbor,format=yuv420p",
                "-c:v", "libx264", "-crf", "16"]
        if os.path.exists(wav):
            cmd += ["-c:a", "aac", "-b:a", "128k", "-shortest"]
        out = os.path.join(odir, name + ".mp4")
        cmd.append(out)
        subprocess.run(cmd, check=True)
        print(f"{name}: {frames} frames @ {fps:.2f} fps -> {out}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
