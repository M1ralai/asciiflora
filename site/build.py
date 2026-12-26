"""Build the website into site/dist: static files only, no server needed.

    python site/build.py            build
    python site/build.py --serve    build and open on http://127.0.0.1:8787
"""
import contextlib
import functools
import glob
import http.server
import io
import json
import os
import shutil
import sys
import tomllib
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DIST = os.path.join(HERE, "dist")
sys.path[:0] = [HERE, ROOT]
ORDER = ["three", "cat", "vase", "pressed", "moth", "sunprint", "candle"]
POSTER = {"cat": 9.9}


def build():
    import bridge
    from PIL import Image

    from glyphgarden import __version__
    from glyphgarden.actors import ACTORS, describe
    from glyphgarden.cli import _reference
    shutil.rmtree(DIST, ignore_errors=True)
    shutil.copytree(os.path.join(HERE, "src"), DIST, ignore=shutil.ignore_patterns(".DS_Store"))
    shutil.copytree(os.path.join(HERE, "fonts"), os.path.join(DIST, "fonts"))
    os.makedirs(os.path.join(DIST, "media"))
    open(os.path.join(DIST, ".nojekyll"), "w").close()

    bridge.start(os.path.join(HERE, "fonts"), os.path.join(ROOT, "plugins"))
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        _reference(True)
    ref = json.loads(out.getvalue())
    ref["actors"] = {k: {**describe(v), "habit": dict(default=v.habit, help="")} for k, v in ACTORS.items()}      # cat and vase included
    flower = lambda **k: dict(dict(type="flower", at=[0, .3, 0], size=3.6, stem="none", entrance="still", face=[-.25, .55, .8]), **k)
    things = {name: flower(species=name) for name in ref["species"]}
    things["tulip"].update(face=[-.2, .93, .32], at=[0, -2.4, 0], size=4)
    things.update(
        butterfly=dict(type="butterfly", size=3.6, rest=.2), moth=dict(type="butterfly", kind_of="moth", size=3.6, rest=.2),
        fern=dict(type="fern", at=[-1.5, -4.4, 0], size=8.5, lean=2.4), leaf=dict(type="leaf", at=[-2, -3, 0], size=7.5, toward=[.5, .7, .4]),
        branch=dict(type="branch", at=[-.6, -4.4, 0], size=3), petals=dict(type="petals", at=[0, 1, 0], size=1.5, count=6, spread=[3, 3]),
        motes=dict(type="motes", size=.12, count=16, spread=[4, 4]), cat=dict(type="cat", at=[-.8, -.8, 0], size=3.1), vase=dict(type="vase", at=[0, -.2, 0], size=3))
    os.makedirs(os.path.join(DIST, "media", "things"))
    for name, a in things.items():
        s = dict(piece=dict(width=1080, height=1080, seconds=6), look=dict(name="graphite", finish=dict(vignette=0.0, grain=0.0)), glyphs=dict(cell=[8, 14]),
                 opening=dict(mode="none"), actor=[{"entrance": "still", **a} if name not in ("petals",) else {**a, "enter": [0, 6]}])
        pixels, w, h = bridge.draw(json.dumps(s), 3, 540)
        Image.fromarray(pixels.reshape(h, w, 4)).convert("RGB").resize((160, 160), Image.LANCZOS).save(os.path.join(DIST, "media", "things", name + ".webp"), quality=80)
    presets = []
    for name in ORDER:
        with open(os.path.join(ROOT, "examples", name, "piece.toml"), "rb") as f:
            state = bridge.clean(tomllib.load(f))
        state["piece"].pop("fps", None)
        pixels, w, h = bridge.draw(json.dumps(state), POSTER.get(name, state["piece"]["seconds"] * .72), 1080)
        Image.fromarray(pixels.reshape(h, w, 4)).convert("RGB").resize((540, 960), Image.LANCZOS).save(os.path.join(DIST, "media", name + ".webp"), quality=84)
        shutil.copy(os.path.join(ROOT, "examples", name, name + ".mp4"), os.path.join(DIST, "media", name + ".mp4"))
        presets.append(dict(name=name, title=state["piece"]["title"], state=state))
    with open(os.path.join(DIST, "assets", "data.js"), "w", encoding="utf-8") as f:
        f.write("// Written by site/build.py from the engine itself.\nexport default " + json.dumps(dict(version=__version__, presets=presets, **ref), ensure_ascii=False) + ";\n")
    with zipfile.ZipFile(os.path.join(DIST, "engine.zip"), "w", zipfile.ZIP_DEFLATED) as z:
        for path in sorted(glob.glob(os.path.join(ROOT, "glyphgarden", "**", "*.py"), recursive=True) + glob.glob(os.path.join(ROOT, "plugins", "*.py"))):
            z.write(path, os.path.relpath(path, ROOT))
        z.write(os.path.join(HERE, "bridge.py"), "bridge.py")
    size = sum(os.path.getsize(p) for p in glob.glob(os.path.join(DIST, "**"), recursive=True) if os.path.isfile(p))
    print(f"site/dist: {size / 1e6:.1f} MB")


class Quiet(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    build()
    if "--serve" in sys.argv:
        print("http://127.0.0.1:8787/editor/", flush=True)
        http.server.ThreadingHTTPServer(("127.0.0.1", 8787), functools.partial(Quiet, directory=DIST)).serve_forever()
