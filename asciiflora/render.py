"""Stills, contact sheets and video."""
from __future__ import annotations

import os
import shutil
import subprocess
from multiprocessing import get_context

from PIL import Image

from .card import NoCard, Studio, i420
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


def draw(path, times, jobs=None, how=_draw):
    jobs = min(jobs or workers(), len(times))
    if jobs <= 1:
        _start(path)
        yield from map(how, times)
        return
    with get_context("spawn").Pool(jobs, _start, (path,)) as pool:
        yield from pool.imap(how, times)


def _bytes(t):
    return i420(_piece.frame(t))


def film(piece, times, jobs=None, log=print, card=True):
    """Pictures as video wants them (I420), drawn by the graphics card, and by the processor from wherever the card stops."""
    n = 0
    if card and len(times) > 20:                               # opening the browser takes longer than a handful of pictures
        try:
            with Studio(piece) as studio:
                for data in studio.frames(times):
                    if not n:
                        log("  drawing with the graphics card")
                    yield data
                    n += 1
        except NoCard as e:
            log(f"  drawing with the processor: {e}")
    if n < len(times):
        yield from draw(piece.path, times[n:], jobs, _bytes)


def sheet(path, times, out, columns=4, width=540):
    frames = [Image.fromarray(f) for f in draw(path, times)]
    w, h = width, round(width * frames[0].height / frames[0].width)
    columns = min(columns, len(frames))
    im = Image.new("RGB", (columns * w, -(-len(frames) // columns) * h))
    for i, f in enumerate(frames):
        im.paste(f.resize((w, h), Image.LANCZOS), (i % columns * w, i // columns * h))
    im.save(out)
    return out


def encoders(crf):
    """Settings for ffmpeg, graphics cards first. At crf 18 the first one looks as good as libx264 does (measured: ssim .982 and .976)."""
    soft = ["-c:v", "libx264", "-preset", "slow", "-crf", str(crf)]
    card = [["-c:v", "h264_videotoolbox", "-profile:v", "high", "-q:v", str(min(max(round(82 - 1.5 * (crf - 18)), 1), 100))],                # Apple
            ["-c:v", "h264_nvenc", "-preset", "p6", "-rc", "vbr", "-cq", str(crf), "-b:v", "0"],                                            # Nvidia
            ["-c:v", "h264_qsv", "-global_quality", str(crf)],                                                                              # Intel
            ["-c:v", "h264_amf", "-quality", "quality", "-rc", "cqp", "-qp_i", str(crf), "-qp_p", str(crf)]]                                 # AMD on Windows
    return card, soft


def encoder(width, height, crf=18, card=True):
    """The first encoder that really writes a picture of this size. A list of encoders only says what ffmpeg was built with, not what the computer has."""
    cards, soft = encoders(crf)
    for e in cards if card else ():
        test = ["ffmpeg", "-v", "error", "-f", "lavfi", "-i", f"color=gray:s={width}x{height}:r=30:d=0.2", *e, "-pix_fmt", "yuv420p", "-f", "null", "-"]
        try:
            if not subprocess.run(test, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=20).returncode:
                return e
        except subprocess.TimeoutExpired:
            pass
    return soft


def video(piece, out, jobs=None, crf=18, log=print, card=True):
    if not shutil.which("ffmpeg"):
        raise RuntimeError("ffmpeg is not installed; it is needed for video")
    cadence, fps = piece.piece["cadence"], piece.fps
    total = round(piece.seconds * fps)
    index = [int(i / fps * cadence + 1e-6) for i in range(total)]
    unique = sorted(set(index))
    if piece.W % 2 or piece.H % 2:
        raise RuntimeError(f"a video needs an even width and height, not {piece.W} x {piece.H}")
    colour = ["-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"]      # as i420() works it out
    cmd = ["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "yuv420p", *colour, "-s", f"{piece.W}x{piece.H}", "-r", str(fps), "-i", "-",
           *encoder(piece.W, piece.H, crf, card), "-pix_fmt", "yuv420p", *colour, "-movflags", "+faststart", out]
    enc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    try:
        for n, (k, data) in enumerate(zip(unique, film(piece, [k / cadence for k in unique], jobs, log, card))):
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
