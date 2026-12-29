"""The test bench: draws the same pieces with the Python engine and with the compiled one and compares them, first the points in space, then the pictures.

    python site/js/bench.py                 everything on the menu, all pieces of the site, looks, characters and random settings
    python site/js/bench.py swan --keep     only cases with "swan" in the name; --keep saves pictures side by side
    python site/js/bench.py --random 300    more random settings
"""
import argparse
import glob
import json
import multiprocessing
import os
import random
import subprocess
import sys
import tempfile

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path[:0] = [HERE, os.path.join(ROOT, "site"), ROOT]
import bridge  # noqa: E402
import compile as compiler  # noqa: E402

bridge.start(os.path.join(ROOT, "site", "fonts"), os.path.join(ROOT, "plugins"))
from asciiflora.actors import ACTORS, COLLECTIONS, describe  # noqa: E402
from asciiflora.glyphs import SETS  # noqa: E402
from asciiflora.looks import LOOKS  # noqa: E402

WIDTH, SAMPLES = 540, 400


def random_thing(r, kind):
    """An actor with a few parameters anywhere in their range, and often an event."""
    doc, a, then = describe(ACTORS[kind]), dict(type=kind, at=[r.uniform(-2, 2), r.uniform(-4, 4), r.uniform(-1, 1)], size=round(r.uniform(1, 4), 2)), {}
    def value(d):
        v = d["default"]
        if d.get("choices"):
            return r.choice(list(d["choices"]))
        if isinstance(v, bool):
            return r.random() < .5
        if isinstance(v, (int, float)):
            lo, hi = d.get("limits") or ((0, max(2 * v, 1)) if v >= 0 else (2 * v, 0))
            x = r.uniform(max(lo, v - (hi - lo) / 3), min(hi, v + (hi - lo) / 3))
            return round(x) if isinstance(v, int) else round(x, 3)
        if d.get("keys"):
            out = {}
            for k in r.sample(list(d["keys"]), min(3, len(d["keys"]))):
                s, _, lo, hi = d["keys"][k]
                mid = s[0] if isinstance(s, tuple) else s
                if not isinstance(s, bool):
                    x = r.uniform(max(lo, mid - (hi - lo) / 5), min(hi, mid + (hi - lo) / 5))
                    out[k] = round(x) if type(s) is int else round(x, 3)
            return out
    skip = ("at", "size", "enter", "seed", "visible", "words", "text", "count")
    for k in r.sample([k for k in doc if k not in skip], min(5, len(doc) - len(skip))):
        v = value(doc[k])
        if v is not None:
            a[k] = v
    a["seed"] = r.randint(1, 50)
    for k in r.sample([k for k, d in doc.items() if type(d["default"]) is float and not d.get("steady") and k != "visible"], 2):
        then[k] = value(doc[k])
    if r.random() < .6:
        a["then"] = [dict(time=[4, 6], ease=r.choice(["soft", "linear", "snap", "spring"]), back=r.random() < .3, **then)]
    elif r.random() < .5:
        a["then"] = [dict(time=[4, 6], into=dict(type=r.choice(["flower", "butterfly", "leaf"]), size=2))]
    if r.random() < .3:
        a.pop("at"), a.update(places=[[-2, 2], [1.5, -1, .5]], stagger=.4)
    return a


def cases(wanted, many):
    out = {}
    for path in sorted(glob.glob(os.path.join(ROOT, "site", "pieces", "*.json"))):
        with open(path, encoding="utf-8") as f:
            s = json.load(f)
        n = s["piece"].get("seconds", 10)
        out["piece " + os.path.basename(path)[:-5]] = (s, [round(n * k, 2) for k in (.12, .3, .5, .72, .93)])
    import tomllib
    for path in sorted(glob.glob(os.path.join(ROOT, "examples", "*", "piece.toml"))):
        with open(path, "rb") as f:
            s = tomllib.load(f)
        n = s["piece"].get("seconds", 10)
        out["example " + os.path.basename(os.path.dirname(path))] = (s, [round(n * k, 2) for k in (.12, .3, .5, .72, .93)])
    for name, box in COLLECTIONS.items():
        for label, thing in box["things"].items():
            out[f"menu {name}: {label}"] = (dict(piece=dict(title=label, seconds=10), actor=[thing]), [1.6, 6.4])
    flower = dict(type="flower", species="peony", size=2.6, stem="none")
    for look in LOOKS:
        for edge in ("type", "drawn"):
            out[f"look {look} {edge}"] = (dict(look=dict(name=look), glyphs=dict(edge=edge), actor=[flower, dict(type="butterfly", at=[0, 5, 1])], caption=[dict(text="for you,\nalways", enter=[1, 3])]), [2.2, 6])
    for name in SETS:
        out[f"characters {name}"] = (dict(glyphs=dict(set=name, cell=[10, 16]), actor=[flower]), [6])
    out["scroll words"] = (dict(scroll=dict(show=True, text="you and me and the sea "), actor=[flower], caption=[dict(text="hello", enter=[1, 2])]), [3, 7])
    out["scroll engine"] = (dict(scroll=dict(show=True, side="top"), actor=[flower]), [3])
    out["scroll piece"] = (dict(scroll=dict(show=True, text="piece", side="left", cover=.9), actor=[flower]), [3])
    out["camera"] = (dict(camera=dict(yaw=[-30, 40], tilt=[0, 20], zoom=[.7, 1.5], center=[0, 1], center_to=[1, 0]), ending=dict(mode="fade"), actor=[flower]), [2, 6, 9.3])
    r = random.Random(7)
    for i in range(many):
        kind = list(ACTORS)[i % len(ACTORS)]
        out[f"random {i} {kind}"] = (dict(piece=dict(seconds=9, seed=r.randint(1, 9)), look=dict(name=r.choice(list(LOOKS))), actor=[random_thing(r, kind)]), [2.4, 5.1, 7])
    return {k: v for k, v in out.items() if all(w in k for w in wanted)}


def draw(job):
    """The answer key: what the Python engine makes of one piece."""
    folder, i, (state, times) = job
    text, out = json.dumps(state), []
    try:
        p = bridge.load(text, WIDTH)
        for k, t in enumerate(times):
            kept, old = {}, p.view
            def view(when, old=old):
                kept.setdefault("scene", old(when))
                return kept["scene"] if len(kept) == 1 and not kept.setdefault("used", 0) else old(when)
            p.view = view
            f = p.frame(t)
            p.view = old
            scene = kept["scene"]
            parts = [np.concatenate(x) for x in zip(*scene.parts)] if scene.parts else [np.zeros((0, 3)), np.zeros((0, 3)), np.zeros(0), np.zeros(0)]
            n = len(parts[0])
            at = np.linspace(0, n - 1, min(n, SAMPLES)).astype(int) if n else np.zeros(0, int)
            f.tofile(os.path.join(folder, f"{i}_{k}.py.rgb"))
            out.append(dict(t=t, n=n, at=at.tolist(), pos=np.round(parts[0][at], 5).ravel().tolist(), nrm=np.round(parts[1][at], 4).ravel().tolist(), tone=np.round(parts[2][at], 4).tolist(), mat=[p.names[int(m)] for m in parts[3][at]], w=f.shape[1], h=f.shape[0]))
        return dict(i=i, state=text, frames=out, handles=json.loads(bridge.handles(text, times[-1], WIDTH)), toml=bridge.toml(text))
    except Exception as e:
        return dict(i=i, state=text, error=f"{type(e).__name__}: {e}", frames=[dict(t=t) for t in times])


def picture(folder, i, k, frame, keep):
    """-> how different the pictures look: as they are, and from a distance, where single characters blend"""
    a, b = (np.fromfile(os.path.join(folder, f"{i}_{k}.{x}.rgb"), np.uint8).reshape(frame["h"], frame["w"], 3).astype(np.float32) for x in ("py", "js"))
    far = lambda v: v[:v.shape[0] // 12 * 12, :v.shape[1] // 12 * 12].reshape(v.shape[0] // 12, 12, v.shape[1] // 12, 12, 3).mean((1, 3))
    d = np.abs(far(a) - far(b)).max(-1)
    if keep:
        from PIL import Image
        Image.fromarray(np.concatenate([a, b, 255 - np.clip(np.abs(a - b) * 2, 0, 255)], 1).astype(np.uint8)).save(keep)
    return float(np.abs(a - b).mean()), float(d.mean()), float(np.quantile(d, .995))


def run(wanted=(), many=140, keep=None, compiled=None):
    if not compiled:
        compiled = os.path.join(HERE, "out")
        compiler.build(compiled)
    todo, rows = cases(wanted, many), []
    with tempfile.TemporaryDirectory() as folder:
        with multiprocessing.get_context("fork").Pool(max(1, (os.cpu_count() or 2) - 2)) as pool:
            keys = list(pool.imap(draw, [(folder, i, c) for i, c in enumerate(todo.values())], chunksize=1))
        with open(os.path.join(folder, "key.json"), "w") as f:
            json.dump(keys, f)
        subprocess.run(["node", os.path.join(HERE, "bench.mjs"), folder, compiled, os.path.join(ROOT, "site", "fonts"), str(WIDTH)], check=True)
        with open(os.path.join(folder, "answer.json")) as f:
            answers = json.load(f)
        for name, key, got in zip(todo, keys, answers):
            row = dict(name=name, py=key.get("error"), js=got.get("error"), notes=got.get("notes", []), ms=got.get("ms"), into='"into"' in key["state"], card='"card' in key["state"])
            if not row["py"] and not row["js"]:
                looks = [picture(folder, key["i"], k, f, keep and os.path.join(keep, f"{name.replace('/', '-').replace(':', '')} {f['t']}.png")) for k, f in enumerate(key["frames"])]
                row.update(near=max(x[0] for x in looks), far=max(x[1] for x in looks), worst=max(x[2] for x in looks))
            rows.append(row)
    return rows


def bad(r):
    """Pictures must agree. Where chance decides or another drawing board is used, single characters may differ, the picture may not:
    things that turn into others are matched by lot, cards and braille are drawn without Pillow. While something surfaces, rounding lets a
    character come a moment earlier or later; then the points no longer line up, so there the picture alone decides."""
    if r["py"] or r["js"]:
        return bool(r["py"]) != bool(r["js"])
    if any("points" not in n and "normals" not in n and "tone" not in n and "materials" not in n for n in r["notes"]):
        return True
    return r["worst"] > (32 if r["into"] else 20 if r["card"] else 16 if "braille" in r["name"] else 12 if not r["notes"] else 8)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("wanted", nargs="*")
    ap.add_argument("--random", type=int, default=140)
    ap.add_argument("--keep", nargs="?", const=os.path.join(HERE, "bench"))
    o = ap.parse_args()
    if o.keep:
        os.makedirs(o.keep, exist_ok=True)
    rows = run(o.wanted, o.random, o.keep)
    for r in sorted(rows, key=lambda r: (bad(r), r.get("worst", 99))):
        if bad(r) or len(rows) < 12:
            print(f"{'BAD ' if bad(r) else 'ok  '}{r['name']:44} near {r.get('near', -1):5.2f}  far {r.get('far', -1):5.2f}  worst {r.get('worst', -1):5.1f}  {r['ms']} ms  py: {r['py']}  js: {r['js']}  {'; '.join(r['notes'][:4])}")
    good = [r for r in rows if not bad(r)]
    print(f"{len(good)} of {len(rows)} cases agree")
    sys.exit(len(good) < len(rows))
