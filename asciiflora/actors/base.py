"""Actor base: a dataclass whose fields ARE its documented, validated parameters."""
from __future__ import annotations

import difflib
import math
from dataclasses import MISSING, dataclass, field, fields

import numpy as np

from ..mathx import TAU, f32, frame_of, shine, smooth, span, turn_about, unit

ACTORS = {}
COLLECTIONS = {}             # name -> dict(title, note, things = {label: the [[actor]] table to start from})
# keys of [[actor]] that the engine handles itself, for every actor. A plugin cannot use these names as parameters.
REPEAT = dict(
    places=([], "[[x, y], [x, y, z], ...]: one copy per position"),
    each=([], "[[actor.each]] tables: one copy per table, each may override any parameter of the actor"),
    stagger=(.6, "seconds between the entrances of the copies"),
    vary=(1.0, "natural differences between copies in size, direction and so on. 0 = identical twins"),
    colors=({}, "colours for this actor only, dark to light, e.g. petal = ['#5a1524', '#c2706b']"),
    then=([], "[[actor.then]] tables: events. time = [7, 8], any parameters with their new values, optional back and ease"),
    glyphs=({}, "characters for this actor only, e.g. petal = 'text:her name '"),
)


# [actor.motion]: what keeps moving. All amounts add up.
MOTION = dict(
    sway=(0.0, "swings from side to side, held at the foot. Units at the top, try 0.4", 0, 5),
    jiggle=(0.0, "quick soft tremble, like jelly. Try 0.08", 0, 1),
    nod=(0.0, "head tips forwards and back, degrees. Try 8", 0, 60),
    turn=(0.0, "turns left and right around its own axis, degrees. Try 10", 0, 180),
    float=(0.0, "rises and sinks, units. Try 0.2", 0, 5),
    breathe=(0.0, "swells and shrinks, share of its size. Try 0.04", 0, .5),
    speed=(1.0, "speed of all movement, the breeze included. 0.5 = half, 2 = double", .05, 5),
)


class Wind(float):
    """Strength of the breeze for one actor. It carries its speed, so sway(p, t, self.wind) knows both."""
    speed = 1.0


def param(default, help, choices=None, vary=0, keys=None, limits=None, steady=False):
    """A documented parameter.

    choices  allowed values: a tuple, or a dict that may still grow (its keys count)
    vary     how much copies of the actor may differ: a share for numbers, an amount per element for lists
    limits   (low, high) for a number. The editor on the website makes a slider of it
    steady   True = events cannot change it, because the movement would jump
    keys     for dict parameters: {key: (default, help, low, high)}. See SHAPE in flora.py
    """
    meta = dict(help=help, choices=choices, vary=vary, keys=keys, limits=limits, steady=steady)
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


def add_collection(name, things, title=None, note=None):
    """Put things on the menu under one heading. Several plugins may add to the same collection.

    things  {"full moon": dict(type="moon", size=2.4, phase=1.0), ...}: what the thing is called and the [[actor]] table it starts from
    """
    box = COLLECTIONS.setdefault(name, dict(title=name, note="", things={}))
    box["title"], box["note"] = title or box["title"], note or box["note"]
    for label, table in things.items():
        if table.get("type") not in ACTORS:
            raise ValueError(f"collection {name!r}, {label!r}: type {table.get('type')!r} is not one of {', '.join(ACTORS)}")
        box["things"][label] = dict(table)


def describe(cls):
    out = {}
    for f in fields(cls):
        default = f.default if f.default is not MISSING else f.default_factory()
        m = f.metadata
        out[f.name] = dict(default=default, help=m.get("help", ""), **({"choices": tuple(m["choices"])} if m.get("choices") else {}),
                           **({"vary": m["vary"]} if m.get("vary") else {}), **({"keys": m["keys"]} if m.get("keys") else {}),
                           **({"limits": list(m["limits"])} if m.get("limits") else {}), **({"steady": True} if m.get("steady") else {}), **({"whole": True} if type(default) is int else {}))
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
    grows = True             # False = draw() takes no notice of progress(). entrance = "grow" then lets the whole thing swell and surface
    paints = ("petal",)      # its materials, the most important one first
    change = None            # what it becomes: see morph.py
    habit = "grow"           # what entrance = "auto" means for this kind of actor. Things that do not grow say "still"

    at: list = param([0, 0, 0], "position [x, y, z]; the frame is 10 wide and 17.8 tall, origin in the centre")
    size: float = param(2.0, "radius in world units", vary=.14)
    angle: float = param(0.0, "degrees turned on the picture around `at`, clockwise. The stem of a flower follows")
    enter: list = param([0, 3], "[start, end] seconds of the entrance")
    seed: int = param(1, "variation; try a few and keep the best silhouette")
    motion: dict = param({}, "[actor.motion]: sway, jiggle, nod, turn, float, breathe and their speed", keys=MOTION)
    visible: float = param(1.0, "share of its characters that show. Use it in [[actor.then]] to dissolve or bring back")
    breeze: float = param(1.0, "how much of piece.wind this actor feels")
    entrance: str = param("auto", "grow = opens and moves in its own way during enter, appear = surfaces in place, character by character, "
                                  "still = there from the first frame, auto = what suits the actor", ("auto", "grow", "appear", "still"))
    alive: bool = param(True, "false = holds perfectly still once it has arrived: no wind, no breathing")

    def prepare(self, wind):
        """Called once. Build static geometry and random choices here."""
        self.wind = Wind(wind * self.breeze)
        self.wind.speed = self.motion.get("speed", 1.0)
        self.rng = np.random.default_rng(self.seed)

    def settle(self):
        """Called by the engine before prepare(): turn entrance into times."""
        self.arrival = list(self.enter)
        self.mode = self.habit if self.entrance == "auto" else self.entrance
        if self.mode != "grow":
            self.enter = [-2.0, -1.0]                      # fully formed whenever we look

    def show(self, scene, t):
        """Called by the engine for every frame. Actors implement draw()."""
        scene.reveal = (span(t, *self.arrival) if self.mode == "appear" else 1.0) * min(max(self.visible, 0), 1)
        if self.mode == "grow" and not self.grows:
            scene.reveal *= self.progress(t)
        if scene.reveal > 0:
            scene.move = self._swelling(self._turned(self._mover(t)), t)
            self.draw(scene, t if self.alive else min(t, self.arrival[1]) if self.mode == "grow" else 0.0)

    def held(self):
        """Where the actor is fixed and how far it reaches above that: (point, height). None = nothing holds it, it moves as a whole."""
        return None

    def turned(self):
        """self.angle as a rotation for row vectors."""
        return turn_about([0, 0, 1], -math.radians(self.angle))

    own_angle = False        # True = draw() takes care of self.angle

    def _turned(self, move):
        if not self.angle or self.own_angle:
            return move
        at, r = point(self.at), self.turned()

        def both(p, n, material):
            p, n = move(p, n, material) if move else (p, n)
            return f32((p - at) @ r + at), f32(n @ r)
        return both

    def _swelling(self, move, t):
        k = .7 + .3 * self.progress(t) if self.mode == "grow" and not self.grows else 1
        if k == 1:
            return move
        at = point(self.at)

        def both(p, n, material):
            p, n = move(p, n, material) if move else (p, n)
            return f32((p - at) * k + at), n
        return both

    def gaze(self):
        """Direction the actor looks, or None."""
        face = getattr(self, "face", None)
        return face if isinstance(face, (list, tuple, np.ndarray)) else None

    head_only = False        # True = nod, turn and breathe move only the part around `at`, such as a blossom on its stem

    def _mover(self, t):
        """self.motion as a function on points, normals and their material, or None."""
        m = {k: v for k, v in self.motion.items() if k != "speed" and v}
        if not m:
            return None
        s, ph = TAU * t * self.motion.get("speed", 1.0), self.seed * 1.7 + self.index * 1.1
        on = span(t, *self.arrival) if self.mode == "grow" else 1.0                      # movement grows with the actor
        at, hold = point(self.at), self.held()
        face = unit([0, 1, 0] if self.gaze() is None else self.gaze())
        side = unit(np.cross(face, f32([0, 1, 0]) if abs(face[1]) < .95 else f32([0, 0, 1])))
        angles = [(side, m.get("nod", 0) * math.sin(s * .30 + ph)), (face, m.get("turn", 0) * math.sin(s * .16 + ph))]
        grow = 1 + m.get("breathe", 0) * math.sin(s * .24 + ph) * on
        fast = TAU * t * min(2.9 * self.motion.get("speed", 1.0), 5.5)                   # faster than this and the drawings cannot follow

        def move(p, n, material):
            near = 1.0
            if self.head_only:                                                           # the stem gives way softly below the blossom
                a, b = (0, 1.1) if material in ("stem", "leaf") else (1.4, 2.3)
                near = 1 - smooth(a, b, np.linalg.norm(p - at, axis=-1, keepdims=True) / max(self.size, .01))
            q = p - at
            for axis, deg in angles:
                if deg:
                    r = turn_about(axis, math.radians(deg) * on)
                    q, n = q + (q @ r - q) * near, n + (n @ r - n) * near
            q = q * (1 + (grow - 1) * near) + at
            w = np.clip((p[..., 1:2] - hold[0][1]) / max(hold[1], .01), 0, 1.3) ** 1.5 if hold else 1.0
            d = f32([m.get("sway", 0) * math.sin(s * .22 + ph), m.get("float", 0) * math.sin(s * .19 + ph), m.get("sway", 0) * .35 * math.cos(s * .17 + ph)])
            q = q + d * w * on
            if "jiggle" in m:
                a = p @ f32([[1.1, .5, .8], [1.7, 1.3, .6], [.4, .9, 1.5]])
                q = q + np.sin(a * 1.6 + fast + ph) * m["jiggle"] * w * on * f32([1, .7, .5])
            return f32(q), f32(n)
        return move

    def progress(self, t, a=0.0, b=1.0):
        """Eased progress of the a..b portion of the entrance."""
        s, e = self.enter
        return span(t, s + (e - s) * a, s + (e - s) * b)

    def draw(self, scene, t):
        raise NotImplementedError


@dataclass
class Solid(Actor):
    """A thing with a front and a back: it can be turned in space. Build it around the origin with size 1 and hand it to put()."""
    habit = "appear"
    grows = False
    yaw: float = param(0.0, "turned to the side around its upright axis, degrees", limits=(-360, 360))
    pitch: float = param(0.0, "tipped forwards (positive) or backwards, degrees", limits=(-360, 360))
    spin: float = param(0.0, "keeps turning around its upright axis: rounds in ten seconds", limits=(-10, 10))

    def turn(self, t):
        yaw = math.radians(self.yaw) + TAU * self.spin * t * self.motion.get("speed", 1.0) / 10
        return turn_about([0, 1, 0], yaw) @ turn_about([1, 0, 0], math.radians(self.pitch))

    def painted(self, t, level):
        """Normals for a painted surface: it keeps the brightness `level` however the thing is turned. See shine()."""
        return shine(level) @ self.turn(t).T

    def put(self, scene, t, p, n, material, tone, keep=None):
        r = self.turn(t)
        scene.add(f32(p) @ r * self.size + point(self.at), f32(n) @ r, material, tone, keep)


def sway(p, t, wind, root_y=-9.0):
    """Shared breeze: the higher a point, the more it moves; gusts travel across the frame."""
    if wind <= 0:
        return p
    q, t, wind = f32(p).copy(), t * getattr(wind, "speed", 1.0), float(wind)      # a plain float keeps the arrays 32 bit
    w = np.clip(p[..., 1] - root_y, 0, None) ** 1.5 * .0042 * wind
    q[..., 0] += w * (np.sin(t * .8 + p[..., 0] * .15) + .35 * np.sin(t * 1.9 + p[..., 1] * .3))
    q[..., 2] += w * .6 * np.cos(t * .6 + p[..., 0] * .2)
    return q
