"""Numbers and plain-language notes, so an agent can judge a piece before showing it.

These are guard rails, not taste: passing them does not make a piece good, and breaking one on purpose is fine.
"""
from __future__ import annotations

import colorsys

import numpy as np

from .mathx import rgb


def _contrast(a, b):
    lin = lambda c: np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4) @ np.array([.2126, .7152, .0722])
    x, y = sorted((float(lin(a)), float(lin(b))), reverse=True)
    return (x + .05) / (y + .05)


def review(piece, times=None):
    times = times or [piece.seconds * f for f in (.12, .35, .6, .85)]
    rows, notes = [], []
    for t in times:
        s = {}
        a = piece.frame(t, s)
        b = piece.frame(t + 1 / piece.piece["cadence"])
        on = s["cover"] > 0
        ys, xs = np.nonzero(on)
        R, C = on.shape
        box = [round(float(v), 3) for v in (xs.min() / C, ys.min() / R, (xs.max() + 1) / C, (ys.max() + 1) / R)] if len(xs) else None
        d = s.get("tones", np.zeros(0))
        rows.append(dict(
            t=round(s["time"], 2), covered=round(float(on.mean()), 3), box=box, characters=s["characters"],
            density_p10=round(float(np.percentile(d, 10)), 2) if len(d) else 0, density_p90=round(float(np.percentile(d, 90)), 2) if len(d) else 0,
            burnt=round(float((d > .97).mean()), 3) if len(d) else 0,
            change=round(float(np.abs(a.astype(np.int16) - b).mean() / 255), 4)))
    main = max(rows, key=lambda r: r["covered"])
    if main["covered"] < .06:
        notes.append("The subject is very small (under 6% of the frame). Raise camera.zoom or actor size.")
    if main["covered"] > .72:
        notes.append("The frame is crowded (over 72% covered). Leave quiet ground: remove an actor or crop on purpose.")
    if main["density_p90"] - main["density_p10"] < .35:
        notes.append("Flat tone: little difference between light and dark. Lower look.light.ambient or raise look.light.shadow.")
    if main["burnt"] > .12:
        notes.append("Large solid areas: characters merge into blocks. Lower look.light.diffuse or widen look.finish.levels.")
    if main["box"]:
        l, top, r, bot = main["box"]
        if abs((l + r) / 2 - .5) < .02 and abs((top + bot) / 2 - .5) < .03 and l > .04:
            notes.append("Dead-centred subject. Try an off-centre placement, a lean, or a deliberate crop.")
        for side, near in (("left", l), ("right", 1 - r), ("top", top)):
            if 0 < near < .025:
                notes.append(f"The subject almost touches the {side} edge. Either crop into it clearly or give it air.")
    if max(r["change"] for r in rows) > .05:
        notes.append("Very busy motion between drawings. Slow down enter times, lower piece.wind or cadence.")
    hues = set()
    used = {a.skin.get(m, m) for a in piece.actors for m in (getattr(a, "material", None), "stem", "leaf") if m}
    for name in used - {None}:
        c = colorsys.rgb_to_hsv(*map(float, rgb(piece.look["materials"].get(name, piece.look["materials"]["default"])[-1])))
        if c[1] > .72 and c[2] > .75:
            notes.append(f"{name.split()[0]} ends in a very saturated colour. Mute it unless it is the single accent.")
        if c[1] > .18:
            hues.add(int(c[0] * 8))
    if len(hues) > 3:
        notes.append("More than three hue families. Keep one family and one accent.")
    for c in piece.captions:
        k = _contrast(rgb(piece.look["text"]) * c["opacity"] + rgb(piece.look["ground"]) * (1 - c["opacity"]), rgb(piece.look["ground"]))
        if k < 3.5:
            notes.append(f"Caption {c['text'][:20]!r} has low contrast ({k:.1f}:1).")
        if c["enter"][1] > piece.seconds - 1.5:
            notes.append(f"Caption {c['text'][:20]!r} finishes too late to be read.")
        if len(c["text"]) > 90:
            notes.append("Long caption. One thought is enough.")
    if main["characters"] < 900:
        notes.append("Few characters: the shape may be hard to read. Use a smaller glyphs.cell or a larger subject.")
    if piece.groups > 6:
        notes.append("More than six [[actor]] entries. Which one is the subject?")
    return dict(title=piece.piece["title"], frames=rows, notes=notes)
