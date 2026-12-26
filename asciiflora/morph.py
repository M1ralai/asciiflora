"""One thing becomes another: [[actor.then]] with into = { type = "swan", ... }.

Both are drawn once, the first as it is when the change begins, the second as it is when the change ends. Every visible point of the one gets a
partner in the other, and the characters travel between them. Nothing else is needed, so any actor can become any other.
"""
from __future__ import annotations

import numpy as np

from .mathx import f32, smooth, unit

MOST = 1 << 17           # points that travel


def split(tables, where):
    """[[actor.then]] tables -> (events before the first change, that change or None, events after it). What follows belongs to the new thing."""
    start = lambda e: (e["time"][0] if isinstance(e.get("time"), list) and e["time"] else e.get("time", 0)) if isinstance(e, dict) else 0
    changes = [e for e in tables if isinstance(e, dict) and "into" in e]
    if not changes:
        return tables, None, []
    first = min(changes, key=start)
    time = first.get("time")
    if isinstance(time, (int, float)) and not isinstance(time, bool):
        time = [time, time + 1.5]
    if not (isinstance(time, list) and len(time) == 2 and all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in time) and time[0] < time[1]):
        raise ValueError(f"{where}: an event with into needs time = [start, end], got {time!r}")
    extra = [k for k in first if k not in ("into", "time", "ease")]
    if extra:
        raise ValueError(f"{where}: write {extra[0]!r} inside into = {{ ... }}, an event with into has only time and ease beside it")
    if not isinstance(first["into"], dict) or "type" not in first["into"]:
        raise ValueError(f"{where}: into needs a type, like into = {{ type = \"flower\", species = \"rose\" }}")
    others = [e for e in tables if e is not first]
    before = [e for e in others if start(e) < time[0]]
    return before, dict(time=[float(x) for x in time], ease=first.get("ease", "linear"), into=first["into"]), [e for e in others if start(e) >= time[0]]


def _front(scene, parts):
    """The points that can be seen, one per raster pixel."""
    pos, nrm, tone, mat = (np.concatenate(x) for x in zip(*parts))
    x, y, z = scene.project(pos)
    ok = np.flatnonzero((x > 0) & (x < scene.w - 1) & (y > 0) & (y < scene.h - 1) & (z > .6))
    ok = ok[np.argsort(-z[ok])]
    who = np.full(scene.w * scene.h, -1, np.int64)
    who[y[ok].astype(np.int64) * scene.w + x[ok].astype(np.int64)] = ok
    ok = who[who >= 0]
    return pos[ok], nrm[ok], tone[ok], mat[ok]


def _order(pos, levels):
    """Halve left and right, then top and bottom, again and again: equal ranks end up in matching corners of both shapes."""
    idx = np.arange(len(pos))[None]
    for k in range(levels):
        o = np.argsort(pos[idx, k % 2 if k else 1], axis=1, kind="stable")
        idx = np.take_along_axis(idx, o, 1).reshape(2 ** (k + 1), -1)
    return idx.ravel()


def pair(first, second, scene, other, seed):
    """Points of both, matched one to one."""
    rng = np.random.default_rng(seed)
    if not first or not second:                            # one of them has nothing to show, such as a thing outside the frame
        return None
    a, b = _front(scene, first), _front(other, second)
    if not len(a[0]) or not len(b[0]):
        return None
    n = 1 << int(np.ceil(np.log2(max(len(a[0]), len(b[0]), 1024))))
    n = min(n, MOST)
    levels = max(2, int(np.log2(n)) - 5)
    out = []
    for part in (a, b):
        m = len(part[0])
        pick = rng.permutation(m)[:n] if m >= n else np.concatenate([np.arange(m), rng.integers(0, m, n - m)])
        part = [x[pick] for x in part]
        o = _order(part[0], levels)
        out.append([x[o] for x in part])
    pos = out[0][0]
    low, high = pos.min(0), pos.max(0)
    rise = (pos[:, 1] - low[1]) / max(high[1] - low[1], 1e-3)
    late = f32(.55 * rise + .45 * rng.random(n))                      # it starts at the bottom, and no two leave together
    side = f32(rng.normal(0, 1, (n, 3)) * [1, .7, .35])
    return dict(a=out[0], b=out[1], late=late, side=side, reach=float(np.linalg.norm(high - low)) * .035)


def travel(scene, m, u):
    """Add the points on their way. u: 0..1"""
    (p, n, tone, mat), (q, k, tone2, mat2) = m["a"], m["b"]
    v = smooth(0, 1, np.clip(u * 1.7 - .7 * m["late"], 0, 1))
    w = v[:, None]
    pos = p + (q - p) * w + m["side"] * m["reach"] * np.sin(np.pi * w)
    k = np.where((n * k).sum(-1, keepdims=True) < 0, -k, k)
    scene.parts.append((f32(pos), unit(n + (k - n) * w), f32(tone + (tone2 - tone) * v), np.where(v < .5, mat, mat2).astype(np.int16)))
