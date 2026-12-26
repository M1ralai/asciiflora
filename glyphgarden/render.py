"""Stills, contact sheets and video."""
from __future__ import annotations

import os
import shutil
import subprocess
from multiprocessing import get_context

from PIL import Image

from .piece import Piece

_piece = None


def _start(path):
    global _piece
    _piece = Piece(path)


def _draw(t):
    return _piece.frame(t)


def workers():
    """About one worker per 1.4 GB of memory, never more than cores - 1."""
    cores = max(1, (os.cpu_count() or 2) - 1)
    try:
        cores = min(cores, max(1, int(os.sysconf("SC_PAGE_SIZE") * os.sysconf("SC_PHYS_PAGES") / 1.4e9)))
    except (ValueError, OSError, AttributeError):
        cores = min(cores, 4)
    return cores


def draw(path, times, jobs=None):
    jobs = min(jobs or workers(), len(times))
    if jobs <= 1:
        _start(path)
        yield from map(_draw, times)
        return
    with get_context("spawn").Pool(jobs, _start, (path,)) as pool:
        yield from pool.imap(_draw, times)


def sheet(path, times, out, columns=4, width=540):
    frames = [Image.fromarray(f) for f in draw(path, times)]
    w, h = width, round(width * frames[0].height / frames[0].width)
    columns = min(columns, len(frames))
    im = Image.new("RGB", (columns * w, -(-len(frames) // columns) * h))
    for i, f in enumerate(frames):
        im.paste(f.resize((w, h), Image.LANCZOS), (i % columns * w, i // columns * h))
    im.save(out)
    return out


def video(piece, out, jobs=None, crf=18, log=print):
    if not shutil.which("ffmpeg"):
        raise RuntimeError("ffmpeg is not installed; it is needed for video")
    cadence, fps = piece.piece["cadence"], piece.fps
    total = round(piece.seconds * fps)
    index = [int(i / fps * cadence + 1e-6) for i in range(total)]
    unique = sorted(set(index))
    cmd = ["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{piece.W}x{piece.H}", "-r", str(fps), "-i", "-",
           "-c:v", "libx264", "-preset", "slow", "-crf", str(crf), "-pix_fmt", "yuv420p", "-movflags", "+faststart", out]
    enc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    try:
        for n, (k, f) in enumerate(zip(unique, draw(piece.path, [k / cadence for k in unique], jobs))):
            data = f.tobytes()
            for _ in range(index.count(k)):
                enc.stdin.write(data)
            if n % 30 == 0:
                log(f"  {n}/{len(unique)} drawings")
    finally:
        enc.stdin.close()
        code = enc.wait()
    if code:
        raise RuntimeError(f"ffmpeg failed ({code})")
    return out
