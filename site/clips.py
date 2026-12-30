"""Films the pieces at the top of the front pages and those that people choose from on the landing pages: site/src/clips. Run it when one of them changes, needs ffmpeg.

    python site/clips.py                 <name>.mp4 is the whole piece, <name>-small.mp4 a quick silent loop for the button, <name>-small.webp its still
    python site/clips.py umbrella lale   only these"""
import json
import os
import subprocess
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "src", "clips")
WHOLE = ["heartbeat", "two-tulips", "queen", "same-moon", "kalbim", "iki-lale", "kupa-kizi", "ay"]
FRONT = {"umbrella": 6.2, "lale": 6.2}                                                     # and the second the film starts with. The flower is open then, goes, and grows again: nobody waits in front of an empty page. <name>.webp is that picture
SMALL = {"heartbeat": 3.6, "two-tulips": 10.6, "queen": 10.6, "same-moon": 10.6}          # and the second its still is taken from. Too small to read, so both languages share them


def film(job):
    import bridge
    name, small = job
    if not getattr(bridge, "_ready", False):
        bridge.start(os.path.join(HERE, "fonts"), os.path.join(HERE, "..", "plugins"))
        bridge._ready = True
    with open(os.path.join(HERE, "pieces", name + ".json"), encoding="utf-8") as f:
        piece = json.load(f)
    seconds, size, rate, step = piece["piece"]["seconds"], (300, 400) if small else (720, 1280), 12 if small else 15, 2 / 12 if small else 1 / 15
    first = 0 if small else FRONT.get(name, 0)
    if small:
        piece.pop("caption", None)

    def frame(t):
        p, w, h = bridge.draw(json.dumps(piece), t, 540 if small else 720)
        img = Image.fromarray(p.reshape(h, w, 4)).convert("RGB")
        return img.crop((0, 72, 540, 792)).resize(size, Image.LANCZOS) if small else img
    path = os.path.join(OUT, name + ("-small" if small else ""))
    ff = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "%dx%d" % size, "-r", str(rate), "-i", "-", "-c:v", "libx264", "-crf", "31" if small else "27" if first else "30",
                           "-preset", "slower", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path + ".mp4"], stdin=subprocess.PIPE)
    for k in range(int(seconds / step)):
        ff.stdin.write(np.asarray(frame((first + k * step) % seconds + .01)).tobytes())
    ff.stdin.close()
    if ff.wait():
        raise SystemExit("ffmpeg failed")
    if small or first:
        frame(SMALL[name] if small else first + .01).save(path + ".webp", quality=82)
    return f"{os.path.basename(path)}.mp4 {os.path.getsize(path + '.mp4') // 1024} KB"


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    with ProcessPoolExecutor(6) as pool:
        for line in pool.map(film, [(n, small) for small, names in ((True, SMALL), (False, [*FRONT, *WHOLE])) for n in names if n in (sys.argv[1:] or [n])]):
            print(line, flush=True)
