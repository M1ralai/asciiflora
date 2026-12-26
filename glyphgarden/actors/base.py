"""Actor base: a dataclass whose fields ARE its documented, validated parameters."""
from __future__ import annotations

from dataclasses import MISSING, dataclass, field, fields

import numpy as np

from ..mathx import f32, span

ACTORS = {}


def param(default, help, choices=None):
    meta = dict(help=help, choices=choices)
    if isinstance(default, (list, dict)):
        return field(default_factory=lambda: type(default)(default), metadata=meta)
    return field(default=default, metadata=meta)


def actor(name):
    """Class decorator: makes the actor available as type = "name" in piece.toml."""
    def wrap(cls):
        cls = dataclass(cls)
        cls.kind = name
        ACTORS[name] = cls
        return cls
    return wrap


def describe(cls):
    out = {}
    for f in fields(cls):
        default = f.default if f.default is not MISSING else f.default_factory()
        out[f.name] = dict(default=default, help=f.metadata.get("help", ""), **({"choices": f.metadata["choices"]} if f.metadata.get("choices") else {}))
    return out


@dataclass
class Actor:
    at: list = param([0, 0, 0], "position [x, y, z]; the frame is 10 wide and 17.8 tall, origin in the centre")
    size: float = param(2.0, "radius in world units")
    enter: list = param([0, 3], "[start, end] seconds of the entrance")
    seed: int = param(1, "variation; try a few and keep the best silhouette")

    def prepare(self, wind):
        """Called once. Build static geometry and random choices here."""
        self.wind = wind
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
