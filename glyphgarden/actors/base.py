"""Actor base: a dataclass whose fields ARE its documented, validated parameters."""
from __future__ import annotations

import difflib
from dataclasses import MISSING, dataclass, field, fields

import numpy as np

from ..mathx import f32, span

ACTORS = {}
# keys of [[actor]] that the engine handles itself, for every actor. A plugin cannot use these names as parameters.
REPEAT = dict(
    places=([], "[[x, y], [x, y, z], ...]: one copy per position"),
    each=([], "[[actor.each]] tables: one copy per table, each may override any parameter of the actor"),
    stagger=(.6, "seconds between the entrances of the copies"),
    vary=(1.0, "natural differences between copies in size, direction and so on. 0 = identical twins"),
    colors=({}, "colours for this actor only, dark to light, e.g. petal = ['#5a1524', '#c2706b']"),
    glyphs=({}, "characters for this actor only, e.g. petal = 'text:her name '"),
)


def param(default, help, choices=None, vary=0, keys=None):
    """A documented parameter.

    choices  allowed values: a tuple, or a dict that may still grow (its keys count)
    vary     how much copies of the actor may differ: a share for numbers, an amount per element for lists
    keys     for dict parameters: {key: (default, help, low, high)}. See SHAPE in flora.py
    """
    meta = dict(help=help, choices=choices, vary=vary, keys=keys)
    if isinstance(default, (list, dict)):
        return field(default_factory=lambda: type(default)(default), metadata=meta)
    return field(default=default, metadata=meta)


def actor(name):
    """Class decorator: makes the actor available as type = "name" in piece.toml."""
    def wrap(cls):
        cls = dataclass(cls)
        clash = [f.name for f in fields(cls) if f.name in (*REPEAT, "type")]
        if clash:
            raise ValueError(f"actor {name!r}: {', '.join(clash)} is reserved by the engine, choose another parameter name")
        cls.kind = name
        ACTORS[name] = cls
        return cls
    return wrap


def describe(cls):
    out = {}
    for f in fields(cls):
        default = f.default if f.default is not MISSING else f.default_factory()
        m = f.metadata
        out[f.name] = dict(default=default, help=m.get("help", ""), **({"choices": tuple(m["choices"])} if m.get("choices") else {}),
                           **({"vary": m["vary"]} if m.get("vary") else {}), **({"keys": m["keys"]} if m.get("keys") else {}))
    return out


def point(p):
    """[x, y] or [x, y, z] -> 3D point."""
    return f32([*p, 0][:3])


def check_keys(given, spec, where):
    """Validate a dict parameter against {key: (default, help, low, high)} and return clean values."""
    out = {}
    for k, v in given.items():
        if k not in spec:
            hint = difflib.get_close_matches(k, spec, 1)
            raise ValueError(f"{where}: unknown key {k!r}" + (f", did you mean {hint[0]!r}?" if hint else f". Allowed: {', '.join(spec)}"))
        default, _, lo, hi = spec[k]
        pair = isinstance(default, tuple)
        if isinstance(default, bool):
            if not isinstance(v, bool):
                raise ValueError(f"{where}.{k} must be true or false, got {v!r}")
            out[k] = v
            continue
        values = list(v) if pair and isinstance(v, (list, tuple)) else [v] * (2 if pair else 1)
        if len(values) != (2 if pair else 1) or any(isinstance(x, bool) or not isinstance(x, (int, float)) for x in values):
            raise ValueError(f"{where}.{k} must be a number" + (" or [heart, rim]" if pair else "") + f", got {v!r}")
        if any(not lo <= x <= hi for x in values):
            raise ValueError(f"{where}.{k} must be between {lo} and {hi}, got {v!r}")
        if isinstance(default, int) and values[0] != int(values[0]):
            raise ValueError(f"{where}.{k} must be a whole number, got {v!r}")
        out[k] = tuple(values) if pair else type(default)(values[0])
    return out


@dataclass
class Stage:
    """What the camera sees at its widest, in world units. Every actor finds it as self.stage."""
    left: float = -5.0
    right: float = 5.0
    bottom: float = -8.9
    top: float = 8.9


@dataclass
class Actor:
    # set by the engine before prepare()
    stage = Stage()          # visible area
    group = ()               # positions of all copies that came from the same [[actor]], this one included
    index = 0                # which copy this is

    at: list = param([0, 0, 0], "position [x, y, z]; the frame is 10 wide and 17.8 tall, origin in the centre")
    size: float = param(2.0, "radius in world units", vary=.14)
    enter: list = param([0, 3], "[start, end] seconds of the entrance")
    seed: int = param(1, "variation; try a few and keep the best silhouette")
    breeze: float = param(1.0, "how much of piece.wind this actor feels")

    def prepare(self, wind):
        """Called once. Build static geometry and random choices here."""
        self.wind = wind * self.breeze
        self.rng = np.random.default_rng(self.seed)

    def progress(self, t, a=0.0, b=1.0):
        """Eased progress of the a..b portion of the entrance."""
        s, e = self.enter
        return span(t, s + (e - s) * a, s + (e - s) * b)

    def draw(self, scene, t):
        raise NotImplementedError


def sway(p, t, wind, root_y=-9.0):
    """Shared breeze: the higher a point, the more it moves; gusts travel across the frame."""
    if wind <= 0:
        return p
    q = f32(p).copy()
    w = np.clip(p[..., 1] - root_y, 0, None) ** 1.5 * .0042 * wind
    q[..., 0] += w * (np.sin(t * .8 + p[..., 0] * .15) + .35 * np.sin(t * 1.9 + p[..., 1] * .3))
    q[..., 2] += w * .6 * np.cos(t * .6 + p[..., 0] * .2)
    return q
