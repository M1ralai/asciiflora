"""Films the pieces that people choose from in the forms, and those that are there from the start: site/src/clips. Run it when one of them changes, needs ffmpeg.

    python site/clips.py                 <name>.mp4 is the whole piece, <name>-small.mp4 a quick silent loop for the button, <name>-small.webp its first picture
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
WHOLE = ["heartbeat", "two-tulips", "queen", "same-moon", "kalbim", "iki-lale", "kupa-kizi", "ay", "buket"]
FRONT = {"umbrella": 6.2, "lale": 6.2, "bouquet": 8.8}      # and the second the film starts with. The flower is open then, goes, and grows again: nobody waits in front of an empty page. <name>.webp is that picture
# and the second the loop starts with, and the one it goes back to. A small one is never empty: before the letters dissolve, the open flower fades into the young one. Too small to read, so both languages share them
SMALL = {"lale": (6.2, 2.6), "bouquet": (8.6, 3), "heartbeat": (3.4, 1.2), "two-tulips": (8.8, 2.6), "queen": (7.8, 1.4), "same-moon": (6, 1.8)}


def film(job):
    import bridge
    name, small = job
    if not getattr(bridge, "_ready", False):
        bridge.start(os.path.join(HERE, "fonts"), os.path.join(HERE, "..", "plugins"))
        bridge._ready = True
    with open(os.path.join(HERE, "pieces", name + ".json"), encoding="utf-8") as f:
        piece = json.load(f)
    seconds, size, rate, step = piece["piece"]["seconds"], (300, 400) if small else (720, 1280), 12 if small else 15, 2 / 12 if small else 1 / 15
    (first, back), end = (SMALL[name], seconds - 1.2) if small else ((FRONT.get(name, 0), 0), seconds)
    if small:
        piece.pop("caption", None)

    def frame(t):
        p, w, h = bridge.draw(json.dumps(piece), t, 540 if small else 720)
        img = Image.fromarray(p.reshape(h, w, 4)).convert("RGB")
        return img.crop((0, 72, 540, 792)).resize(size, Image.LANCZOS) if small else img
    path = os.path.join(OUT, name + ("-small" if small else ""))
    ff = subprocess.Popen(["ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "%dx%d" % size, "-r", str(rate), "-i", "-", "-c:v", "libx264", "-crf", "31" if small else "27" if name in ("umbrella", "lale") else "30",
                           "-preset", "slower", "-pix_fmt", "yuv420p", "-movflags", "+faststart", path + ".mp4"], stdin=subprocess.PIPE)
    for k in range(int((end - back) / step)):
        t = back + (first - back + k * step) % (end - back)
        img = frame(t + .01)
        if small and t > end - 1:                                      # the last second of the piece, half a second here
            img = Image.blend(img, frame(back + t - end + .01), t - end + 1)
        ff.stdin.write(np.asarray(img).tobytes())
    ff.stdin.close()
    if ff.wait():
        raise SystemExit("ffmpeg failed")
    if first:
        frame(first + .01).save(path + ".webp", quality=82)
    return f"{os.path.basename(path)}.mp4 {os.path.getsize(path + '.mp4') // 1024} KB"


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    with ProcessPoolExecutor(6) as pool:
        for line in pool.map(film, [(n, small) for small, names in ((True, SMALL), (False, [*FRONT, *WHOLE])) for n in names if n in (sys.argv[1:] or [n])]):
            print(line, flush=True)
