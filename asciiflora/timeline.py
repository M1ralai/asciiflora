"""Events: [[actor.then]] moves any parameter of an actor to a new value at a given time.

Nothing is remembered between frames. The parameters at time t are computed from the piece alone, and the actor is built from them.
"""
from __future__ import annotations

import difflib
import math

from .actors.base import check_keys
from .actors.flora import SPECIES
from .mathx import ease

EASES = {
    "soft": ease,                                                                             # slow in, slow out
    "linear": lambda u: min(max(u, 0.0), 1.0),
    "snap": lambda u: 1 - (1 - min(max(u, 0.0), 1.0)) ** 4,                                   # quick, then settles
    "spring": lambda u: 0.0 if u <= 0 else 1.0 if u >= 1 else 1 - (1 - u) ** 2 * math.exp(-3 * u) * math.cos(5.5 * math.pi * u),
}
OWN = dict(time="[start, end] in seconds, or one number for a change of one second", back="true = go there and return within the time",
           ease="soft, linear, snap or spring",
           into="{ type = \"...\", ... } the actor turns into another one, letter by letter. Everything after this event belongs to the new one")
FIXED = ("seed", "enter", "entrance", "alive")


def _number(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool)


def _hex(stops, n):
    """List of colours -> n colours as rgb lists."""
    c = [[int(s[i:i + 2], 16) for i in (1, 3, 5)] for s in stops]
    out = []
    for i in range(n):
        u = i / max(n - 1, 1) * (len(c) - 1)
        a, b = c[int(u)], c[min(int(u) + 1, len(c) - 1)]
        out.append([x + (y - x) * (u - int(u)) for x, y in zip(a, b)])
    return out


def _base(params, doc, path, colours):
    """The value a parameter has before any event."""
    k = path[0]
    if k == "colors":
        return colours(path[1])
    v = params.get(k, doc[k]["default"])
    if len(path) == 1:
        return v
    if path[1] in v:
        return v[path[1]]
    if k == "shape" and params.get("species", doc.get("species", {}).get("default")) in SPECIES:
        return SPECIES[params.get("species", doc["species"]["default"])][path[1]]
    return doc[k]["keys"][path[1]][0]


def read(tables, params, doc, colours, check_colours, where):
    """Validate the tables of one actor. -> list of events, sorted by start"""
    events = []
    for i, raw in enumerate(tables):
        at, raw = f"{where}.then {i + 1}", dict(raw)
        if "time" not in raw:
            raise ValueError(f"{at} needs time = [start, end]")
        time = raw.pop("time")
        time = [time, time + 1] if _number(time) else time
        if not (isinstance(time, list) and len(time) == 2 and all(map(_number, time)) and time[0] < time[1]):
            raise ValueError(f"{at}.time must be [start, end] in seconds, got {time!r}")
        back, how = raw.pop("back", False), raw.pop("ease", "linear" if "shed" in raw else "soft")
        if not isinstance(back, bool):
            raise ValueError(f"{at}.back must be true or false")
        if how not in EASES:
            raise ValueError(f"{at}.ease: {how!r} is not one of {', '.join(EASES)}")
        if not raw:
            raise ValueError(f"{at} changes nothing. Add a parameter with its new value, such as open = 0.2")
        to = {}
        for k, v in raw.items():
            if k == "colors":
                for m, stops in check_colours(v, f"{at}.colors").items():
                    to[k, m] = stops
                continue
            if k not in doc and k in doc["motion"]["keys"]:
                raise ValueError(f"{at}: write it as motion = {{ {k} = {v} }}")
            if k not in doc or k in FIXED:
                can = [n for n, d in doc.items() if n not in FIXED and not d.get("steady") and (isinstance(d["default"], (float, list)) or d.get("keys"))]
                hint = difflib.get_close_matches(k, can, 1)
                raise ValueError(f"{at}: {k!r} cannot be changed" + (f", did you mean {hint[0]!r}?" if hint else f". Possible: colors, {', '.join(can)}"))
            if doc[k].get("keys"):
                for n, x in check_keys(v, doc[k]["keys"], f"{at}.{k}").items():
                    if n == "speed" or isinstance(doc[k]["keys"][n][0], (bool, int)):
                        raise ValueError(f"{at}.{k}.{n} cannot change gradually, set it on the actor")
                    to[k, n] = x
                continue
            old = _base(params, doc, (k,), colours)
            if isinstance(old, list) and isinstance(v, list) and len(v) == 2 and len(old) == 3:
                v = [*v, old[2]]
            if isinstance(old, float) and _number(v) and not doc[k].get("steady"):
                to[k,] = float(v)
            elif isinstance(old, list) and old and all(map(_number, old)) and isinstance(v, list) and len(v) == len(old) and all(map(_number, v)):
                to[k,] = [float(x) for x in v]
            elif isinstance(old, (float, list)) and not doc[k].get("steady"):
                raise ValueError(f"{at}.{k} must look like the value it changes, {old!r}, got {v!r}")
            else:
                raise ValueError(f"{at}.{k} cannot change gradually, set it on the actor")
        events.append(dict(start=float(time[0]), end=float(time[1]), back=back, ease=EASES[how], to=to))
    return sorted(events, key=lambda e: e["start"])


def values(events, params, doc, colours, t):
    """-> {path: value at time t} for everything that has started to change"""
    now = {}
    for e in events:
        u = (t - e["start"]) / (e["end"] - e["start"])
        if u <= 0 or (e["back"] and u >= 1):
            continue
        k = math.sin(math.pi * ease(u)) if e["back"] else e["ease"](u)
        for path, target in e["to"].items():
            old = now.get(path, None)
            if old is None:
                old = _base(params, doc, path, colours)
            if path[0] == "colors":
                n = max(len(old), len(target))
                mix = [[a + (b - a) * min(max(k, 0), 1) for a, b in zip(x, y)] for x, y in zip(_hex(old, n), _hex(target, n))]
                now[path] = ["#" + "".join(f"{round(c):02x}" for c in stop) for stop in mix]
            elif isinstance(old, (list, tuple)):
                now[path] = type(old)(a + (b - a) * k for a, b in zip(old, target))
            else:
                now[path] = old + (target - old) * k
            if len(path) == 2 and path[0] != "colors":                          # a spring may overshoot, but not out of range
                low, high = doc[path[0]]["keys"][path[1]][2:]
                v = now[path]
                now[path] = tuple(min(max(x, low), high) for x in v) if isinstance(v, tuple) else min(max(v, low), high)
    return now


def apply(params, now):
    """Parameters with the changed values in place. Colours are handled by the piece."""
    out = {k: dict(v) if isinstance(v, dict) else v for k, v in params.items()}
    for path, v in now.items():
        if path[0] == "colors":
            continue
        if len(path) == 1:
            out[path[0]] = v
        else:
            out.setdefault(path[0], {})[path[1]] = v
    return out
