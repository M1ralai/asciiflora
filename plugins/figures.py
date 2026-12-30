"""Figures with a skeleton: angels, a hooded figure. Use it with plugins = ["figures.py"].

One body, many clothes. `stance` is the pose to start from; [actor.pose] turns single bones from there, in degrees, and [[actor.then]] can
move them: pose = { arm_left = 60 }. "left" is the left side of the picture.

How it is built: every muscle is an egg that hangs on a bone, and one skin is stretched over all of them (Skin). Cloth is that skin a little
further out, or a sheet around both legs.
"""
from asciiflora.extend import *

add_material("skin", like="petal")
add_material("feather", like="wing")
add_material("cloth", like="petal")
add_material("cape", like="petal_alt")
add_material("hair", like="body")
add_material("gold", like="core")
add_material("stone", like="body")

SIDES = {"left": -1, "right": 1}
turned = lambda what: (0.0, what + ", degrees", -360, 360)
POSE = dict(
    torso=turned("leans to the right"), torso_fwd=turned("bows"), head=turned("tilts to the right"), head_fwd=turned("nods"), head_turn=turned("looks to the right"),
    **{f"{b}_{s}{f}": turned(h) for s in SIDES for b, f, h in (
        ("arm", "", "upper arm, outwards and up"), ("arm", "_fwd", "upper arm, towards you"), ("elbow", "", "forearm, outwards"), ("elbow", "_fwd", "forearm, bends up towards you"),
        ("leg", "", "thigh, outwards"), ("leg", "_fwd", "thigh, lifts towards you"), ("knee", "", "lower leg, outwards"), ("knee", "_fwd", "lower leg, towards you; negative = bends back"),
        ("wing", "", "wing, up"))})

both = lambda **k: {f"{n.removesuffix('_fwd')}_{s}{'_fwd' if n.endswith('_fwd') else ''}": v for s in SIDES for n, v in k.items()}
STANCES = {
    "stand": dict(arm_left=13, arm_left_fwd=-4, elbow_left=-7, elbow_left_fwd=20, arm_right=15, arm_right_fwd=6, elbow_right=-10, elbow_right_fwd=28, leg_left=3, leg_left_fwd=-2, leg_right=9, leg_right_fwd=13,
                  knee_right=-6, knee_right_fwd=-20, torso=-3, torso_fwd=-3, head=7, head_fwd=12, head_turn=-14),
    "defiant": dict(arm_left=40, arm_left_fwd=-14, elbow_left=-104, elbow_left_fwd=26, arm_right=20, arm_right_fwd=-4, elbow_right=-4, elbow_right_fwd=22, leg_left=4, leg_left_fwd=-2, leg_right=13, leg_right_fwd=15,
                    knee_right=-8, knee_right_fwd=-22, torso=4, torso_fwd=-3, head=-5, head_fwd=20, head_turn=16),
    "arms open": dict(both(arm=52, arm_fwd=12, elbow=12, elbow_fwd=26, leg=4), leg_right=8, leg_right_fwd=10, knee_right_fwd=-14, head_fwd=-4),
    "crossed arms": dict(arm_left=8, arm_left_fwd=38, elbow_left=-76, elbow_left_fwd=62, arm_right=8, arm_right_fwd=30, elbow_right=-84, elbow_right_fwd=48, leg_left=9, leg_right=-1, leg_right_fwd=16,
                         knee_right=4, knee_right_fwd=-24, torso=5, head=-9, head_fwd=12, head_turn=8),
    "pray": dict(both(arm=15, arm_fwd=30, elbow=36, elbow_fwd=112, leg=3), leg_right_fwd=10, knee_right_fwd=-16, torso_fwd=5, head_fwd=26),
    "kneel": dict(both(arm=8, arm_fwd=34, elbow=-20, elbow_fwd=34), torso_fwd=16, head_fwd=30, leg_right_fwd=82, leg_right=14, knee_right=-10, knee_right_fwd=-84, leg_left=8, leg_left_fwd=-4,
                  knee_left_fwd=-84),
    "collapse": dict(both(leg=9, leg_fwd=78, knee=-4, knee_fwd=-160), torso_fwd=30, torso=-3, head_fwd=34, head=-6, arm_left=12, arm_left_fwd=34, elbow_left=-4, elbow_left_fwd=10, arm_right=10,
                     arm_right_fwd=20, elbow_right=-20, elbow_right_fwd=40, wing_left=-34, wing_right=-30),
    "sit": dict(both(leg=13, leg_fwd=76, knee=-8, knee_fwd=-86, arm=14, arm_fwd=44, elbow=-40, elbow_fwd=34), torso_fwd=18, head_fwd=34),
    "brood": dict(leg_left=20, leg_left_fwd=80, knee_left=-34, knee_left_fwd=-74, leg_right=14, leg_right_fwd=62, knee_right=-8, knee_right_fwd=-60, torso_fwd=7, torso=5, head=-10, head_fwd=28, head_turn=-6,
                  arm_left=128, arm_left_fwd=16, elbow_left=108, elbow_left_fwd=14, arm_right=12, arm_right_fwd=24, elbow_right=-34, elbow_right_fwd=42),
    "fall": dict(torso=10, torso_fwd=-12, head_fwd=-20, head=14, arm_left=118, elbow_left=30, arm_left_fwd=6, elbow_left_fwd=10, arm_right=78, elbow_right=40, elbow_right_fwd=20, leg_left=3, leg_left_fwd=22,
                 knee_left_fwd=-58, leg_right=6, leg_right_fwd=-6, knee_right=2, knee_right_fwd=-22, wing_left=-4, wing_right=0),
    "fly": dict(both(arm=34, arm_fwd=-16, elbow=8, elbow_fwd=14, wing=10), torso_fwd=10, head_fwd=-14, leg_left=4, leg_left_fwd=-12, knee_left_fwd=-34, leg_right=5, knee_right_fwd=-22),
}
HEAD = 1.13                                                                     # a little larger than life: a face needs characters
PALMS = {"stand": 62, "crossed arms": 20, "pray": 88, "arms open": 5, "fall": 20, "fly": 10}                 # how far the palms are turned to the body
POINTED = {"fall": 50, "fly": 55, "collapse": 40}                                                            # toes, degrees


def swing(side, fwd, sign=1, up=False):
    """Rotation of a bone in its parent: first towards you, then in the picture."""
    s = 1 if up else -1
    return turn_about([1, 0, 0], s * math.radians(fwd)) @ turn_about([0, 0, 1], -s * sign * math.radians(side))


def soften(v, r):
    """A row of numbers without its corners."""
    w = np.hanning(2 * r + 3)[1:-1]
    return f32(np.convolve(np.pad(v, r, mode="edge"), w / w.sum(), "valid"))


near = lambda d, w: np.exp(-(d / w) ** 2)                                      # a soft mark: 1 at d = 0, gone at 2 w
ridge = lambda x: np.abs(np.sin(x)) ** .65                                    # cloth: round backs, narrow valleys


class Skin:
    """One smooth surface over many eggs. egg(): a muscle on a bone; cover(): the points of the surface."""
    kept = {}

    def __init__(self, k):
        self.k, self.eggs, self.seen = k, [], []

    def egg(self, c, r, radii, own=True):
        """c: centre, r: rotation whose rows are the axes, radii along them. own=False: it only shapes its neighbours."""
        self.eggs.append(np.concatenate([f32(c), f32(r).ravel(), f32(radii)]))
        self.seen.append(own)
        return self

    def distance(self, p, eggs):
        """-> how far outside the skin, direction away from it"""
        c, r, s = eggs[:, :3], eggs[:, 3:12].reshape(-1, 3, 3), eggs[:, 12:]
        into = r / s[..., None]                                              # world -> the unit ball of every egg, one matrix each
        home = np.einsum("mij,mj->mi", into, c)
        q = [p @ into[:, a].T - home[:, a] for a in range(3)]                # per axis: points x eggs. Not one flat matrix: the graphics card would lose sight of which egg is meant
        far = np.sqrt(q[0] ** 2 + q[1] ** 2 + q[2] ** 2) + 1e-6
        steep = np.sqrt((q[0] / s[:, 0]) ** 2 + (q[1] / s[:, 1]) ** 2 + (q[2] / s[:, 2]) ** 2) / far + 1e-6
        d = (far - 1) / steep
        low = d.min(1, keepdims=True)
        w = np.exp((low - d) / self.k)
        total = w.sum(1, keepdims=True)
        w = w / (far * steep * total)
        g = (q[0] * w) @ into[:, 0] + (q[1] * w) @ into[:, 1] + (q[2] * w) @ into[:, 2]
        return (low - self.k * np.log(total))[:, 0], unit(g)

    def cover(self, res, out=0.0):
        """Points about one pixel apart on the skin, `out` further away from it, and the normals."""
        eggs, own = np.stack(self.eggs), np.array(self.seen)
        apart = np.linalg.norm(eggs[:, None, :3] - eggs[None, own, :3], axis=-1) - eggs[:, None, 12:].max(-1) - eggs[None, own, 12:].max(-1)
        near_ = own | (apart.min(1) < out + 4 * self.k)                      # what is far away cannot shape it
        eggs, own = eggs[near_], own[near_]
        key = (eggs.round(4).tobytes(), own.tobytes(), res, out, self.k)
        if key in Skin.kept:
            return Skin.kept[key]
        start = []
        for e, mine in zip(eggs, own):
            if mine:
                p, _ = ellipsoid(e[12:] + out, max(int(max(e[12:]) * res * 1.7), 7))
                start.append(p.reshape(-1, 3) @ e[3:12].reshape(3, 3) + e[:3])
        p = f32(np.concatenate(start))
        d, g = self.distance(p, eggs)
        p, d, g = (v[d > out - max(1.3 * self.k, .012)] for v in (p, d, g))              # what lies deep inside is never seen
        for _ in range(2):
            p = p - g * (d - out)[:, None]
            d, g = self.distance(p, eggs)
        ok = np.abs(d - out) < .006
        if len(Skin.kept) > 160:
            Skin.kept.clear()
        Skin.kept[key] = p[ok], g[ok]
        return Skin.kept[key]


@actor("figure")
class Figure(Solid):
    paints = ("skin", "cloth", "feather", "hair", "gold", "cape", "stone")
    stance: str = param("stand", "the pose to start from", tuple(STANCES))
    pose: dict = param({}, "[actor.pose]: single bones, degrees added to the stance", keys=POSE)
    build: float = param(.4, "0 = slender, 1 = muscular", limits=(0, 1))
    clothes: str = param("robe", "what it wears", ("robe", "wrap", "suit", "coat"))
    wings: str = param("feathers", "kind of wings", ("none", "feathers"))
    wing_size: float = param(1.0, "length of the wings", limits=(.1, 3))
    spread: float = param(.8, "wings: 0 = folded, 1 = wide open", limits=(0, 1.2))
    flap: float = param(.06, "how far the wings beat", limits=(0, 1))
    lost: float = param(0.0, "share of the feathers that are gone", limits=(0, 1))
    hair_style: str = param("long", "hair or a hood", ("long", "short", "none", "hood"))
    halo: float = param(0.0, "size of the halo, 0 = none", limits=(0, 3))
    cape: float = param(0.0, "length of a cape, 1 = to the ground, 0 = none", limits=(0, 1.5))
    rock: float = param(0.0, "size of the rock it sits on, 0 = none", limits=(0, 2))
    dark: float = param(0.0, "1 = black clothes and wings on paper looks too. Choose dark colours as well: [actor.colors] feather, cloth", limits=(0, 1))
    gust: float = param(1.0, "how much cloth and hair move", limits=(0, 4))

    def prepare(self, wind):
        super().prepare(wind)
        base = STANCES[self.stance]
        self.k = {n: base.get(n, 0) + self.pose.get(n, 0) for n in POSE}
        self.bones()

    def bones(self):
        """Forward kinematics: where every joint is, and how every bone is turned. size = half of the standing height, at = the hips."""
        k, J, R = self.k, {}, {}
        up, down = f32([0, 1, 0]), f32([0, -1, 0])
        J["hip"], R["hip"] = f32([0, 0, 0]), f32(np.eye(3))
        s = np.linspace(0, 1, 9)
        self.spine, self.spine_r = [J["hip"]], [R["hip"]]
        for a in s[1:]:                                                      # the back bends along its length
            r = swing(k["torso"] * a, k["torso_fwd"] * a, up=True)
            self.spine.append(self.spine[-1] + up @ r * .56 / 8)
            self.spine_r.append(r)
        R["torso"], J["neck"] = self.spine_r[-1], self.spine[-1]
        R["head"] = turn_about([0, 1, 0], math.radians(k["head_turn"])) @ swing(k["head"], k["head_fwd"], up=True) @ R["torso"]
        J["chin"] = J["neck"] + up @ lerp(R["torso"], R["head"], .4) * .085
        J["head"] = J["chin"] + f32([0, .128, .03]) @ R["head"]
        for n, sg in SIDES.items():
            J["shoulder_" + n] = J["neck"] + f32([sg * .195, -.055, 0]) @ R["torso"]
            r = R["arm_" + n] = swing(k["arm_" + n], k[f"arm_{n}_fwd"], sg) @ R["torso"]
            J["elbow_" + n] = J["shoulder_" + n] + down @ r * .30
            r = R["elbow_" + n] = swing(k["elbow_" + n], k[f"elbow_{n}_fwd"], sg) @ r
            J["wrist_" + n] = J["elbow_" + n] + down @ r * .27
            J["thigh_" + n] = f32([sg * .095, -.03, 0])
            r = R["leg_" + n] = swing(k["leg_" + n], k[f"leg_{n}_fwd"], sg)
            J["knee_" + n] = J["thigh_" + n] + down @ r * .45
            r = R["knee_" + n] = swing(k["knee_" + n], k[f"knee_{n}_fwd"], sg) @ r
            J["ankle_" + n] = J["knee_" + n] + down @ r * .43
            J["blade_" + n] = J["neck"] + f32([sg * .07, -.13, -.09]) @ R["torso"]
        self.J, self.R = J, R

    def joints(self, t):
        """For the editor: the bones that can be pulled. -> {key of pose: (pivot, tip, sign)} in world units"""
        r = self.turn(t)
        J = self.J
        out = {"torso": ("hip", "neck", 1), "head": ("neck", "head", 1)}
        for n, sg in SIDES.items():
            out |= {f"arm_{n}": ("shoulder_" + n, "elbow_" + n, -sg), f"elbow_{n}": ("elbow_" + n, "wrist_" + n, -sg),
                    f"leg_{n}": ("thigh_" + n, "knee_" + n, -sg), f"knee_{n}": ("knee_" + n, "ankle_" + n, -sg)}
        flip = 1 if (f32([0, 0, 1]) @ r)[2] >= 0 else -1
        place = lambda j: J[j] @ r * self.size @ self.turned() + point(self.at)
        return {k: (place(a), place(b), s * flip) for k, (a, b, s) in out.items()}

    # ---------- drawing ----------
    def draw(self, scene, t):
        self.res = max(int(self.size * scene.px), 20)                         # raster pixels per unit of the body
        self.time = t * self.motion.get("speed", 1.0)
        lamp = LAMP @ self.turned().T @ self.turn(t).T                        # a little light from everywhere, so that no limb gets lost
        fill = dict(feather=1.1, cloth=.45, cape=.50, hair=.75, gold=.8, skin=.42, stone=.30)
        # black clothes and wings: dim on a dark ground by their colours, on paper by more ink
        dim = lambda m: 1 - .72 * self.dark if scene.ink and m not in ("skin", "gold", "stone") else 1
        facing = f32([0, 0, 1]) @ self.turn(t).T

        def add(p, n, m, tone, keep=None):
            n = f32(np.broadcast_to(n, np.shape(p)))
            n = np.where((n @ facing)[..., None] < 0, -n, n)
            if m == "gold" and scene.ink:                                      # gold leaf is dark on paper
                n, tone = unit(n - 2.2 * lamp), .1
            elif m != "gold":                                                   # the middle of the range: light then has room to model the form
                tone = .80 * np.clip(tone, -.45, 1.1) - .17 - .38 * (1 - dim(m))
            self.put(scene, t, p, unit(n + (0 if m == "gold" and scene.ink else fill.get(m, .12)) * dim(m) * lamp), m, tone, keep)
        wear = self.clothes
        if self.rock:
            self.stone(add)
        self.body(add)
        self.head(add)
        if wear == "robe":
            self.skirt(add, 1.03, wear)
        elif wear in ("wrap", "coat"):
            self.skirt(add, {"wrap": .47 if self.stance in ("sit", "brood", "collapse", "kneel", "fall") else .72, "coat": .82}[wear], wear)
        if self.wings != "none":
            for n, sg in SIDES.items():
                self.feathers(add, n, sg)
        if self.cape:
            self.mantle(add)
        if self.halo:
            a = np.linspace(0, TAU, 5 * self.res)
            p, n = tube(f32(np.stack([.15 * np.cos(a), 0 * a, .15 * np.sin(a)], -1)) * self.halo, .008, 8)
            r = turn_about([1, 0, 0], .30) @ self.R["head"]
            add(p @ r + self.J["head"] + f32([0, .20, -.02]) @ self.R["head"], LAMP, "gold", .95)

    # ---------- the body ----------
    def torso(self, x, y, z=0.0):
        """A place in the trunk -> point, rotation. y: 0 = hips, .56 = neck; the back may be bent."""
        s = min(max(y / .56, 0), 1) * 8
        i = min(int(s), 7)
        r = self.spine_r[i] + (self.spine_r[i + 1] - self.spine_r[i]) * (s - i)
        base = f32(self.spine[i] + (self.spine[i + 1] - self.spine[i]) * (s - i)) + f32([0, y - min(max(y, 0), .56), 0]) @ r
        return base + f32([x, 0, z]) @ r, r

    def muscles(self):
        """The eggs: {part: [(centre, rotation, radii)]}"""
        J, R, m = self.J, self.R, self.build
        fat = lambda a, b: a + (b - a) * m
        parts = {"trunk": []}

        def trunk(x, y, z, *radii, tilt=0.0, part="trunk"):
            for sg in ((-1, 1) if x else (1,)):
                c, r = self.torso(sg * x, y, z)
                parts[part].append((c, turn_about([0, 0, 1], sg * math.radians(tilt)) @ r, radii))
        trunk(0, .015, -.005, .128, .085, .085)                                # pelvis
        trunk(.062, -.035, -.045, .072, .080, .066)
        trunk(0, .14, .004, fat(.094, .108), .115, .074)                       # belly, ribs
        trunk(.075, .095, 0, .045, .085, .055)
        trunk(0, .335, -.008, fat(.122, .142), .165, fat(.086, .098))
        trunk(fat(.055, .070), fat(.388, .405), fat(.052, .062), fat(.056, .080), fat(.050, .056), fat(.040, .046), tilt=16)
        trunk(fat(.085, .118), .325, -.025, fat(.045, .055), .125, .060, tilt=-8)
        trunk(.066, .528, -.024, .088, fat(.026, .036), .040, tilt=-20)        # from the neck to the shoulders
        trunk(.088, .498, .042, .078, .011, .012, tilt=6)
        if m > .45:
            for y, w in ((.245, .026), (.180, .027), (.115, .026)):
                trunk(.028, y, .066, w, .030, .016 + .010 * m)
            trunk(.098, .235, .036, .022, .065, .040, tilt=-12)
        neck = lerp(R["torso"], R["head"], .5)
        parts["trunk"].append((lerp(J["neck"], J["chin"], .45) + f32([0, 0, .004]) @ neck, neck, (fat(.043, .054), .092, fat(.046, .056))))
        for n, sg in SIDES.items():
            def at(part, bone, joint, eggs, turn=None):
                r = R[f"{bone}_{n}"] if turn is None else turn
                parts[f"{part}_{n}"] = parts.get(f"{part}_{n}", []) + [(J[f"{joint}_{n}"] + f32([sg * c[0], c[1], c[2]]) @ r, r, k) for c, k in eggs]
            f = fat(.84, 1.1)
            at("arm", "arm", "shoulder", [((.006, -.040, 0), (.056 * f, .082, .058 * f)), ((0, -.165, .018), (.034 * f, .088, .036 * f)), ((.008, -.150, -.020), (.036 * f, .100, .035 * f)),
                                          ((0, -.295, 0), (.032, .042, .032))])
            at("arm", "elbow", "elbow", [((.012, -.072, .006), (.034 * f, .098, .033 * f)), ((-.012, -.080, -.004), (.029 * f, .098, .030 * f)), ((0, -.190, 0), (.023, .100, .019))])
            palm = turn_about([0, 1, 0], -sg * math.radians(PALMS.get(self.stance, 40))) @ R["elbow_" + n]
            R["palm_" + n] = palm
            fingers = [((0, -.046, 0), (.033, .046, .014)), ((-.030, -.040, .012), (.012, .034, .012)), ((-.040, -.072, .018), (.009, .024, .009))]
            for i in range(4):
                x, long = (i - 1.5) * .0165, .033 - .004 * abs(i - 1.4)
                fingers += [((x, -.088 - .3 * long, .004), (.0085, long, .0088)), ((x * 1.04, -.088 - 1.75 * long, .015), (.0075, long * .85, .0078))]
            at("hand", "palm", "wrist", fingers, palm)
            f = fat(.88, 1.06)
            at("leg", "leg", "thigh", [((0, -.150, .022), (.066 * f, .185, .058 * f)), ((.028, -.235, .010), (.043 * f, .150, .046 * f)), ((-.028, -.335, .020), (.032 * f, .068, .032 * f)),
                                       ((0, -.215, -.032), (.055 * f, .190, .046 * f)), ((-.026, -.095, -.004), (.046 * f, .120, .054 * f)), ((0, -.448, .010), (.040, .046, .040))])
            at("leg", "knee", "knee", [((.017, -.120, -.020), (.035 * f, .105, .039 * f)), ((-.017, -.135, -.020), (.034 * f, .110, .039 * f)), ((0, -.200, .008), (.028, .215, .028)),
                                       ((0, -.418, -.002), (.025, .036, .029))])
            foot = turn_about([1, 0, 0], math.radians(POINTED.get(self.stance, 0) + (45 if self.stance == "kneel" and sg < 0 else 4))) @ turn_about([0, 1, 0], sg * .18) @ R["knee_" + n]
            R["foot_" + n] = foot
            at("foot", "foot", "ankle", [((0, -.008, 0), (.026, .040, .030)), ((0, -.044, -.022), (.026, .024, .032)), ((0, -.034, .038), (.029, .026, .062)), ((.004, -.050, .092), (.038, .013, .036)),
                                         ((-.020, -.050, .118), (.013, .011, .020))], foot)
        return parts

    NEXT = {"trunk": ("arm_left", "arm_right", "leg_left", "leg_right"), "arm": ("trunk", "hand"), "hand": ("arm",), "leg": ("trunk", "foot"), "foot": ("leg",)}

    def surface(self, parts, name, out=0.0):
        base, _, side = name.partition("_")
        s = Skin(.009 if base in ("hand", "foot") else .020 - .010 * self.build + .3 * out)
        for e in parts[name]:
            s.egg(*e)
        for other in self.NEXT[base]:
            other = other if other in parts else f"{other}_{side}"
            for e in parts[other]:
                s.egg(*e, own=False)
        return s.cover(self.res, out)

    def inside(self, p):
        """Points of the body -> x, y, z along the trunk (straight, as if the back were not bent). Good enough for seams and folds."""
        best = np.argmin(((p[:, None] - f32(self.spine)[None]) ** 2).sum(-1), axis=1)
        r, c = f32(self.spine_r)[best], f32(self.spine)[best]
        q = np.einsum("nj,nij->ni", p - c, r)
        return q[:, 0], q[:, 1] + best * .07, q[:, 2]

    def body(self, add):
        wear = self.clothes
        parts = self.muscles()
        hood = self.hair_style == "hood"
        for name in parts:
            base, _, side = name.partition("_")
            dressed = wear in ("suit", "coat") or wear == "robe" and hood and base == "arm"
            if wear == "robe" and base == "leg" and self.stance not in ("fall", "fly"):
                continue
            if not dressed or base == "hand" or name == "trunk":
                p, n = self.surface(parts, name)
                add(p, n, "skin", self.drawing(p, n, name))
            if wear == "robe" and name == "trunk":
                self.bodice(add, parts)
            if dressed and base != "hand":
                if base == "foot":
                    p, n = self.surface(parts, name, .006)
                    add(p, n, "hair", .55)
                elif name == "trunk":
                    self.jacket(add, parts, wear)
                else:
                    self.sleeve(add, parts, name, .010 if base == "leg" else .013)
        if wear == "robe" and hood:
            for n, sg in SIDES.items():
                self.bell(add, n)

    def drawing(self, p, n, name):
        """What a pencil would add on the skin: the lines light alone does not show."""
        if name != "trunk":
            return .86
        x, y, z = self.inside(p)
        ax, front, m = np.abs(x), z > .02, self.build
        mark = .30 * near(x, .006) * smooth(.12, .20, y) * smooth(.47, .42, y)
        mark = mark + .38 * m * near(y - .352 - .9 * np.clip(ax - .03, 0, 1) ** 1.4, .010) * smooth(.012, .035, ax) * smooth(.150, .115, ax)
        mark = mark + .30 * m * near(y - .275 + 1.4 * ax ** 1.1, .008) * (ax < .10) * (ax > .03)
        mark = mark + .35 * near(y - .055 - .55 * ax, .008) * (ax > .035) * m + .55 * near(np.hypot(x, y - .135), .007)
        mark = mark + .5 * near(np.hypot(ax - .078, y - .383), .008)
        return .88 - mark * front

    def cloth(self, add, p, n, folds, keep=None, m="cloth", deep=.014, tone=(.05, .85), ink=0.0):
        """Folds on a surface: folds(points) -> 0 (valley) .. 1 (back). It lifts the points and bends the light."""
        h = folds(p)
        e = .004
        g = f32(np.stack([folds(p + f32(np.eye(3)[i]) * e) - h for i in range(3)], -1)) / e * deep
        g = g - n * (g * n).sum(-1, keepdims=True)
        add(p + n * (h * deep)[..., None], unit(n - g), m, tone[0] + tone[1] * h - ink, keep)

    def bodice(self, add, parts):
        """The upper half of a Greek dress: gathered under the chest, held on the shoulders."""
        p, n = self.surface(parts, "trunk", .008)

        def folds(q):
            x, y, z = self.inside(q)
            low = ridge(x * 62 + 1.2 * np.sin(y * 9 + self.seed))              # gathered below the girdle
            up = ridge(np.abs(x) * 58 + (y - .27) * 34)                      # a hanging V above it
            return np.where(y < .272, low, up) * np.clip(.4 + 2.6 * np.abs(y - .272), 0, 1)
        x, y, z = self.inside(p)
        ax = np.abs(x)
        neck = np.where(z > 0, .395 + 1.05 * np.clip(ax - .012, 0, 1), .47)
        closed = self.hair_style == "hood"
        keep = (y < neck) & ((ax < .152) | (y < .40)) & (ax < .178) | (y > .44) & (ax > .098) & (ax < .148) & (y < .60)
        if closed:                                                           # a habit goes up to the throat
            keep, neck = y < .60, 9
        self.cloth(add, p, n, folds, keep, ink=.35 * near(y - neck, .006) * (ax < .10))
        p, n = p + n * .010, n
        add(p, n, "gold", .55 + .4 * np.sin(x * 150 + y * 260), np.abs(y - .272) < .013)

    def jacket(self, add, parts, wear):
        p, n = self.surface(parts, "trunk", .014 if wear == "suit" else .020)
        x, y, z = self.inside(p)
        ax, front = np.abs(x), z > 0
        shirt = front & (ax < np.clip((y - .20) * .30, 0, .075)) if wear == "suit" else front & (ax < np.clip((y - .02) * .17, .012, .09))
        lapel = front & ~shirt & (ax < np.clip((y - .17) * .52, 0, .125)) & (y > .19)
        folds = lambda q: (lambda x, y, z: .75 + .25 * ridge(x * 26 + 14 * (y - .2) * np.sign(x) + 1.5 * np.sin(y * 18)))(*self.inside(q))
        edge = near(ax - np.clip((y - .20) * .30, 0, .075), .006) + near(ax - np.clip((y - .17) * .52, 0, .125), .006) * (y > .19)
        self.cloth(add, p, n, folds, ~shirt & (y < .575), deep=.006, tone=(.15, .52), ink=-.22 * lapel + .45 * edge * front)
        if wear == "suit":
            q, m = self.surface(parts, "trunk", .010)
            x, y, z = self.inside(q)
            tie = np.abs(x) < .010 + .012 * smooth(.48, .22, y)
            add(q, m, "skin", .92, (z > 0) & (np.abs(x) < .075) & (y > .19) & ~tie)
            add(q + m * .006, m, "cape", .5, (z > 0) & tie & (y > .19) & (y < .50))
        c, r = self.J["neck"], self.R["torso"]                                 # a standing collar, open at the front
        a, u = np.meshgrid(np.linspace(-.18 * np.pi, 1.18 * np.pi, self.res), np.linspace(0, 1, self.res // 4), indexing="ij")
        a = -a
        high = (.075 if wear == "suit" else .145) * (.75 + .25 * np.sin(-a))
        w = .078 + (.045 if wear == "coat" else .008) * u
        q = f32(np.stack([w * np.cos(a) * 1.05, -.030 + high * u, w * np.sin(a) * .95 - .006], -1))
        add(q @ r + c, sheet_normals(q) @ r, "cloth", .55 + .3 * (u > .88))

    def sleeve(self, add, parts, name, out):
        """Cloth around an arm or a leg: it creases where the limb bends."""
        base, _, side = name.partition("_")
        joint = self.J[("elbow_" if base == "arm" else "knee_") + side]
        top = self.J[("shoulder_" if base == "arm" else "thigh_") + side]
        p, n = self.surface(parts, name, out)

        def folds(q):
            d = np.linalg.norm(q - joint, axis=-1)
            return .55 + .45 * ridge(d * 60 + (q @ f32([14, 5, 9]))) * near(d, .15) - .1 * ridge(q @ f32([24, 9, 12]) + self.seed)
        self.cloth(add, p, n, folds, np.linalg.norm(p - top, axis=-1) < 2, deep=.007, tone=(.16, .50))

    def bell(self, add, n):
        """A wide sleeve that hangs open at the wrist."""
        a, b, r = self.J["elbow_" + n], self.J["wrist_" + n], self.R["elbow_" + n]
        m = int(.34 * self.res * 1.7)
        u = np.linspace(-.12, 1.02, m)
        path = f32(a + (b - a) * u[:, None]) + f32([0, -1, 0]) * (.055 * np.clip(u, 0, 1) ** 2)[:, None]
        self.sheet(add, path, r, .054 + .050 * np.clip(u, 0, 1) ** 1.5, .050 + .060 * np.clip(u, 0, 1) ** 1.5, 6, .10)

    def sheet(self, add, path, r, rx, rz, count, depth, m="cloth", twist=0.0, keep=None):
        """A tube of cloth with folds along it."""
        rows, around = len(path), max(int((rx.max() + rz.max()) * self.res * 4.6), 16)
        a, u = np.linspace(0, TAU, around, endpoint=False)[None], np.linspace(0, 1, rows)[:, None]
        h = ridge(count * (a + twist * u) / 2 + .6 * np.sin(2 * a + self.seed))
        k = 1 + depth * (.4 + .6 * u) * (h - .6)
        x, z = (np.broadcast_to(f32(v) @ r, (rows, 3)) for v in ([1, 0, 0], [0, 0, 1]))
        p = f32(path[:, None] + x[:, None] * (np.cos(a) * rx[:, None] * k)[..., None] + z[:, None] * (np.sin(a) * rz[:, None] * k)[..., None])
        add(p, self.outwards(p, path), m, .26 + .58 * h, keep)

    @staticmethod
    def outwards(p, path):
        closed = np.concatenate([p[:, -1:], p, p[:, :1]], 1)
        n = np.cross(np.gradient(closed, axis=0), np.gradient(closed, axis=1))[:, 1:-1]
        return unit(np.where((n * (p - path[:, None])).sum(-1, keepdims=True) < 0, -n, n))

    # ---------- cloth around the legs ----------
    def skirt(self, add, long, wear):
        """Cloth from the waist over both legs: it lies on the limb that carries it and falls in folds beside it."""
        top = {"robe": .20, "wrap": .085, "coat": .16}[wear]
        n = int((long + top) * self.res * 1.7)
        s = np.linspace(-top, long, n)
        legs = []
        for side in SIDES:
            q = f32([self.J["thigh_" + side], self.J["knee_" + side], self.J["ankle_" + side]])
            legs.append(f32(np.stack([np.interp(np.clip(s, 0, 1), [0, .5, 1.0], q[:, i]) for i in range(3)], -1)))
        A, B = legs
        trunk = f32([self.torso(0, max(-v, 0))[0] for v in s])
        drop = f32([0, -1, 0]) * np.clip(s - 1, 0, 1)[:, None]
        A, B = (np.where(s[:, None] < 0, trunk, q) + drop for q in (A, B))
        A, B = (np.stack([soften(q[:, i], max(int(.05 * self.res), 1)) for i in range(3)], -1) for q in (A, B))
        mid = (A + B) / 2
        half = np.linalg.norm(B - A, axis=1) / 2
        x = unit(np.where(half[:, None] > .02, B - A, f32([1, 0, 0])) + f32([.3, 0, 0]))
        along = unit(np.gradient(mid, axis=0))
        z = unit(np.cross(x, along))
        z = np.where((z @ f32([0, 0, 1]))[:, None] < -.3, -z, z)
        x = unit(np.cross(along, z))
        x = np.where((x @ f32([1, 0, 0]))[:, None] < 0, -x, x)
        limb = np.interp(s, [-.16, -.08, .02, .12, .30, .50, .62, .95], [.100, .108, .120, .100, .082, .066, .066, .050])
        wide = np.interp(s, [-.16, -.08, .02, .10], [.022, .024, .018, 0])                       # the trunk is wider than deep
        ease = {"robe": .010, "wrap": .022, "coat": .026}[wear]
        flare = {"robe": .085, "wrap": .07, "coat": .16}[wear]
        t, g = self.time, self.gust
        around = int((half.max() + limb.max() + flare) * self.res * 8)
        a, u = np.linspace(0, TAU, around, endpoint=False)[None], np.clip((s + top) / (long + top), 0, 1)[:, None]
        ca, sa = np.cos(a), np.sin(a)

        def reach(c, sn):                                                     # the hull round both legs, as seen from the middle
            q = f32(mid)
            la, lb = (((k - q) * x).sum(-1)[:, None] * c + ((k - q) * z).sum(-1)[:, None] * sn for k in (A, B))
            r = (limb + ease)[:, None] + (wide[:, None] * np.abs(c))
            soft = .018
            top_ = np.maximum(la, lb)
            return top_ + soft * np.log(np.exp((la - top_) / soft) + np.exp((lb - top_) / soft)) + r - soft * .69
        h = f32(reach(ca, sa))
        dh = f32(np.gradient(np.concatenate([h[:, -1:], h, h[:, :1]], 1), a[0, 1] - a[0, 0], axis=1)[:, 1:-1])
        X, Z = h * ca - dh * sa, h * sa + dh * ca
        # folds: they start in the waist, run down slightly aslant, and lie flat where the cloth is stretched over a thigh or a knee
        lean = {"robe": 1.9, "wrap": 1.6, "coat": .15}[wear]
        breeze = g * .22 * np.sin(t * .9 + 3 * u + a)
        phase = a + lean * u * np.sign(np.sin(a) + .2) * .55 + .16 * np.sin(3 * a + self.seed) + .10 * np.sin(4 * u + 2 * a)
        big, fine = ridge(5 * phase + breeze), ridge(11 * phase + 1.7 + 2 * u + breeze)
        tight = np.zeros_like(h)
        if wear in ("robe", "wrap"):
            for limb_, sg in ((A, -1), (B, 1)):
                fwd = ((limb_ - mid) * z).sum(-1)[:, None]
                side = ((limb_ - mid) * x).sum(-1)[:, None]
                tight = np.maximum(tight, near((X - side) / .055, 1) * (Z > 0) * np.clip(.25 + 7 * fwd, 0, 1) * smooth(-.02, .10, s)[:, None] * smooth(.78, .5, s)[:, None])
        loose = (1 - .85 * tight)
        lift = (.65 * big + .35 * fine) * loose
        open_ = flare * np.clip(u, 0, 1) ** 1.7
        pool = .11 * smooth(.93, 1.04, s)[:, None] if wear == "robe" and self.stance not in ("fly", "fall") else 0
        swing_ = .035 * g * u ** 2 * np.sin(a * 2 + t * 1.1)
        out = open_ * (.35 + .65 * big) + pool * (.5 + .8 * big) + swing_ + (.014 + .044 * u ** .8) * (lift - .5) * (1.6 if wear == "wrap" else 1)
        p = f32(mid[:, None] + x[:, None] * (X + out * ca)[..., None] + z[:, None] * (Z + out * sa * .85)[..., None])
        tone = -.05 + 1.0 * lift + .62 * tight + .10 * near(u - 1, .02)
        keep = None
        if wear == "coat":                                                   # open at the front
            gap = np.abs((a - np.pi / 2 + np.pi) % TAU - np.pi)
            keep = gap > .05 + .62 * u ** 1.3
            tone = tone * .8 + .25 * near(gap - .08 - .62 * u ** 1.3, .05)
        slant = .16 * (.5 - .5 * np.cos(a - .5)) if wear == "wrap" else 0
        uneven = 1 - slant - (.03 * np.sin(2 * a + self.seed) + .02 * np.sin(5 * a)) * (wear != "coat") - .035
        add(p, self.outwards(p, f32(mid)), "cloth", tone, (u < uneven) & (True if keep is None else keep))
        if wear == "wrap":                                                   # the twisted roll at the hips, and its loose end
            a = np.linspace(0, TAU, int(self.res * 2.6))
            c, r = self.torso(0, .035)
            line = f32(np.stack([.168 * np.cos(a), .030 * np.sin(a - .5) + .012 * np.sin(3 * a), .132 * np.sin(a) + .004], -1)) @ r + c
            p, nr = tube(line, .034 + .008 * np.sin(5 * a + 1), 26)
            v = np.linspace(0, TAU, 26, endpoint=False)[None]
            add(p, nr, "cloth", .28 + .60 * ridge(1.5 * v + 9 * a[:, None]))
            m = max(int(.42 * self.res * 1.6), 12)
            u, v = np.meshgrid(np.linspace(0, 1, m), np.linspace(-1, 1, max(m // 2, 10)), indexing="ij")
            foot = self.torso(-.155, .03, .05)[0]
            h = ridge(v * 4.2 + .8 * np.sin(3 * u))
            p = foot + f32(np.stack([v * (.028 + .045 * u) - .03 * u + .02 * g * u * np.sin(t + 2 * u), -.36 * u - .03 * v * u, .02 * np.sin(np.pi * u) + .022 * h], -1))
            add(p, sheet_normals(p), "cloth", .22 + .62 * h, u < .97 - .05 * np.abs(v))

    def mantle(self, add):
        """A cape from the shoulders, behind the body."""
        n, w = int(self.cape * self.res * 1.8) + 12, int(self.res * 1.7)
        u, v = np.meshgrid(np.linspace(0, 1, n), np.linspace(-1, 1, w), indexing="ij")
        T, t, g = self.R["torso"], self.time, self.gust
        low = min(self.J[f"{j}_{s}"][1] for j in ("ankle", "knee") for s in SIDES) - .07
        top = self.J["neck"] + (np.stack([v * .205, -.03 - .05 * v ** 2, -.105 + .06 * v ** 2], -1) @ T)
        drop = (self.J["neck"][1] - low) * min(self.cape, 1) + max(self.cape - 1, 0)
        f = v * 7.5 + self.seed + .5 * np.sin(v * 3) + .35 * g * np.sin(t * .8 + u * 2)
        h = ridge(f)
        p = f32(top + np.stack([v * u * .24 + .04 * g * u ** 2 * np.sin(t * .7 + v), -drop * u, -.12 * u + (h - .5) * .07 * (.25 + u) + .05 * g * u ** 2 * np.sin(t * 1.1 + v * 2) - .07 * np.sin(np.pi * u)], -1))
        add(p, sheet_normals(p), "cape", .16 + .70 * h, u < .985 - .012 * np.sin(v * 31))

    def stone(self, add):
        """The rock under a sitting figure: big planes, rough edges."""
        k = self.rock
        n = int(.75 * self.res * k)
        p, _ = ellipsoid([1, 1, 1], n)
        rng = np.random.default_rng([self.seed, 9])
        cut = unit(rng.normal(size=(26, 3)) * f32([1, .8, 1]))
        far = np.min(np.where(p @ cut.T > .12, rng.uniform(.80, 1.02, 26) / np.maximum(p @ cut.T, .12), 9), -1)          # a ball cut by planes
        far = np.minimum(far, 1.12) + .012 * np.sin(p[..., 0] * 31) * np.sin(p[..., 1] * 27 + p[..., 2] * 23)
        q = f32(p * far[..., None] * f32([.50, .52, .36]) * k)
        flat = q[..., 1] > .36 * k
        q[..., 1] = np.where(flat, .36 * k + (q[..., 1] - .36 * k) * .2, q[..., 1])
        seat = f32([0, -.085 - .37 * k, -.10])
        nr = sheet_normals(q)
        nr = np.where((nr * q).sum(-1, keepdims=True) < 0, -nr, nr)
        add(q + seat, nr, "stone", .62 + .18 * np.sin(q[..., 0] * 40 + 9 * np.sin(q[..., 1] * 18)), q[..., 1] > -.46 * k)

    # ---------- the head ----------
    def head(self, add):
        c, r, t0 = self.J["head"], self.R["head"], self.time
        m = self.build
        s = Skin(.0075)
        I = np.eye(3)

        def egg(x, y, z, *radii, tilt=0.0):
            for sg in ((-1, 1) if x else (1,)):
                s.egg(f32([sg * x, y, z]), turn_about([0, 0, 1], sg * math.radians(tilt)) if tilt else I, radii)
        egg(0, .034, -.016, .080, .090, .096)
        egg(0, -.020, .026, .060, .085, .062)
        egg(.034 + .006 * m, -.064, .014, .030, .038, .050)
        egg(0, -.106, .062, .020 + .008 * m, .017, .018)
        egg(.046, -.020, .052, .022, .017, .026)
        egg(.031, .026, .074, .030, .0095, .014, tilt=-4)
        egg(0, .006, .088, .0095, .034, .012)
        egg(0, -.027, .101, .0125, .0115, .015)
        egg(.010, -.031, .092, .008, .008, .011)
        egg(0, -.062, .084, .021, .0065, .010)
        egg(0, -.075, .082, .017, .0075, .010)
        egg(.082, -.004, -.004, .009, .028, .018)
        p, n = s.cover(self.res)
        x, y, z = p.T
        front, ax = z > .03, np.abs(x)
        lid = y - .004 + 9 * (ax - .031) ** 2
        mark = front * (1.25 * near(ax - .033, .017) * near(lid, .0085) + .45 * near(ax - .031, .024) * near(y - .010, .016) + .85 * near(ax - .035, .021) * near(y - .036 - .12 * (ax - .02), .0060)
                        + 1.0 * near(y + .0685, .0055) * (ax < .022) + .60 * near(y + .042, .0065) * (ax < .017) + .30 * near(y + .090, .007) * (ax < .018) + .30 * near(ax - .017, .006) * near(y + .015, .025)
                        + .35 * near(ax - .052 + .25 * (y + .05), .010) * near(y + .055, .022))
        shade = .5 if self.hair_style == "hood" else 0                       # the face lies in shadow
        lamp = LAMP @ self.turned().T @ self.turn(t0).T                       # faces are drawn more than lit: they must be read at a glance
        add(p @ r * HEAD + c, (shine(.36) if shade else unit(n @ r + .75 * lamp)), "skin", 1.0 - mark - shade * 1.5)
        if self.hair_style in ("long", "short"):
            self.hair(add)
        if self.hair_style == "hood":
            self.hood(add)

    def hair(self, add):
        """Locks: each one a flat ribbon that leaves the parting, turns at the temple and curls."""
        c, r, t, g = self.J["head"], self.R["head"], self.time, self.gust
        long = self.hair_style == "long"
        q, m = ellipsoid([.090, .100, .106], max(int(.11 * self.res * 2.4), 10))       # the scalp, so that nothing shines through
        q = q + f32([0, .036, -.020])
        keep = (q[..., 1] > .072 - .9 * np.clip(.050 - q[..., 2], 0, 1)) & (q[..., 1] > -.075)
        add(q @ r * HEAD + c, m @ r, "hair", .10, keep)
        rng = np.random.default_rng([self.seed, 5])
        count, rows = (54, max(int(.42 * self.res), 14)) if long else (62, max(int(.20 * self.res), 10))
        down = f32([0, -1, 0]) @ r.T                                          # hair hangs, whatever the head does
        for i in range(count):
            a = (i * GOLDEN) % TAU if not long else np.pi * (1.0 + .5 * (2 * ((i * .618) % 1) - 1) * 1.55) + np.pi / 2
            lat = .25 + .75 * ((i * .381) % 1) if not long else .30 + .55 * ((i * .381) % 1)
            face = math.sin(a) > .45                                          # locks over the forehead stay short
            root = f32([.084 * math.cos(a) * math.sin(lat * 1.55), .040 + .094 * math.cos(lat * 1.55), -.018 + .098 * math.sin(a) * math.sin(lat * 1.55)])
            out = unit(f32([math.cos(a), .15, math.sin(a)]))
            size = (.30 + .10 * rng.random()) if long and not face else (.046 if face else .115 + .05 * rng.random())
            u = np.linspace(0, 1, rows)[:, None]
            curl = (2.0 if long else 1.25) * math.pi * u + rng.random() * TAU
            wide = (.011 + .010 * u) if long else .016 * u ** .7
            side = unit(np.cross(out, down) + 1e-4)
            path = root + out * (.030 * np.sin(np.pi * np.clip(u * 1.25, 0, 1)) + (.012 if long else .026) * u) + down * size * u ** 1.15 \
                + side * np.sin(curl) * wide * 1.3 + out * np.cos(curl) * wide * .8 + side * g * .012 * u ** 2 * np.sin(t * 1.1 + i)
            if long:
                path = path + f32([math.copysign(.028, math.cos(a)), 0, .035 * (abs(math.cos(a)) > .75)]) * smooth(.25, .7, u)       # over the shoulders
            thick = (.0155 if long else .0165) * np.sin(np.pi * np.clip(.18 + .82 * u, 0, 1)) ** .6 + .001
            pt, nr = tube(f32(path), thick[:, 0], 10)
            v = np.arange(10)[None] / 10 * TAU
            add(pt @ r * HEAD + c, nr @ r, "hair", .20 + .45 * np.abs(np.sin(v * 1.5 + i)) + .50 * ((i * .73) % 1) - .12 * u)

    def hood(self, add):
        c, r = self.J["head"], self.R["head"]
        n = max(int(.17 * self.res * 3), 20)
        v, a = np.meshgrid(np.linspace(0, 1, n), np.linspace(0, TAU, 4 * n, endpoint=False), indexing="ij")
        ball = np.sin(v * 2.6 + .02) + .45 * smooth(.75, 1, v)
        q = f32(np.stack([(.128 + .10 * v ** 4) * np.cos(a) * ball, .158 * np.cos(v * 2.6) + .008 - .03 * v ** 4, (.150 + .06 * v ** 4) * np.sin(a) * ball - .030], -1))
        q[..., 1] += .022 * np.clip(q[..., 1] / .17, 0, 1) ** 3 * near(q[..., 0], .06)                 # it ends in a point
        q[..., 2] -= .030 * np.clip(q[..., 1] / .17, 0, 1) ** 2
        h = ridge(5 * a + 6 * v)
        q = q * (1 + .035 * (h - .5) * v)[..., None]
        x, y, z = q[..., 0], q[..., 1], q[..., 2]
        d = (x / .084) ** 2 + ((y + .030) / .138) ** 2
        opening = (z > -.02) & (d < 1)
        q = q + f32([0, 0, .028]) * (near(d - 1, .5) * (z > -.02))[..., None]
        add(q @ r * HEAD + c, sheet_normals(q) @ r, "cloth", np.where((z > -.02) & (d < 1.28), .95, .30 + .45 * h), ~opening)

    # ---------- wings ----------
    def wing_frame(self, n, sg):
        """-> function from the plane of the wing (x outwards, y up) into the space of the body, the openness, the beat"""
        beat = self.flap * math.sin(self.time * 1.7) * (1 if self.stance != "fall" else 1.4)
        lift = math.radians(self.k["wing_" + n]) + beat * .6
        o = min(max(self.spread + beat * .25, 0), 1.2)
        r = turn_about([0, 0, 1], lift) @ turn_about([0, 1, 0], .16 + .30 * (1 - min(o, 1)) - beat * .5)
        root, T = self.J["blade_" + n], self.R["torso"]

        def put(p, normal=False):
            q = f32(p) @ r
            q = q * f32([sg, 1, 1])
            return q @ T if normal else q * self.wing_size @ T + root
        return put, o

    def feathers(self, add, n, sg):
        """A bird's wing: the arm goes up, bends at the wrist, and carries four layers of feathers, small ones over long ones."""
        put, o = self.wing_frame(n, sg)
        mix = lambda a, b: f32(a) + (f32(b) - f32(a)) * o
        arm = f32([mix([.02, .02], [.02, .02]), mix([.10, .20], [.20, .20]), mix([.17, .37], [.42, .43]), mix([.27, .385], [.66, .50]), mix([.33, .27], [.86, .47])])
        rng = np.random.default_rng([self.seed, sg + 2])
        curve = spline(np.concatenate([arm, np.zeros((5, 1))], 1), 200)[:, :2]
        at = lambda u: curve[int(np.clip(u, 0, 1) * 199)]
        ang = lambda lo, hi: math.radians(lo + (hi - lo) * o)
        rows = []                                                              # base on the arm, direction, length, half width, bow, layer
        for i in range(11):                                                    # primaries: a fan at the hand, the outer ones longest
            u = i / 10
            rows.append((at(.62 + .38 * u), ang(-98 + 5 * u, -82 + 76 * u ** 1.25), (.62 + .52 * u ** .8) * (1.12 - .14 * o) - .10 * u ** 4, .046, -.13, 0))
        for i in range(12):                                                    # secondaries along the forearm
            u = i / 11
            rows.append((at(.06 + .56 * u), ang(-100 + 2 * u, -97 + 14 * u), .40 + .24 * u, .046, -.05, 0))
        for layer, count, long, wide in ((1, 17, .37, .040), (2, 18, .235, .036), (3, 19, .150, .032), (4, 20, .090, .028), (5, 20, .050, .024)):
            for i in range(count):
                u = i / (count - 1)
                rows.append((at(.03 + .97 * u) + f32([0, -.012 * (5 - layer) * 0]), ang(-99 + 3 * u, -97 + 14 * u + 58 * max(u - .55, 0) ** 1.1 / .45 ** 1.1), long * (.72 + .42 * math.sin(np.pi * (.12 + .75 * u))), wide, -.05, layer))
        m = max(int(self.res * self.wing_size), 16)
        sets = {}                                                              # feathers of one kind are worked out together, as one array
        for j, (base, a, long, wide, bow, layer) in enumerate(rows):
            if rng.random() >= self.lost * (1.1 if layer < 2 else .7):
                sets.setdefault((layer, bow), []).append((base[0], base[1], a + rng.normal(0, .015 + .16 * self.lost), long, wide, j))
        for (layer, bow), many in sets.items():
            longest, widest = max(x[3] for x in many), max(x[4] for x in many)
            v, u = np.meshgrid(np.linspace(-1, 1, max(int(widest * m * 2.8), 6)), np.linspace(0, 1, max(int(longest * m * 1.4), 8)), indexing="ij")
            x, y, a, long, wide, j = (f32(k)[:, None, None] for k in zip(*many))
            tip = .84 if layer == 0 else .62
            half = wide * np.minimum(1, .55 + 1.5 * u) * np.sqrt(np.clip(1 - np.clip((u - tip) / (1.004 - tip), 0, 1) ** 2, 0, 1))
            c, s, along, across = np.cos(a), np.sin(a), u * long, v * half + bow * u ** 2 * long
            z = .011 * layer + .0035 * (j % 2) - .010 * v + .035 * u * (1 - u) - .02 * u * (layer == 0)
            p = np.stack([x + c * along - s * across, y + s * along + c * across, z], -1)
            k, l = v * .75, .7 * (u - .55)
            nr = unit(np.stack([-s * k - c * l, c * k - s * l, np.full(z.shape, .75)], -1))
            edge = np.maximum(np.abs(v), np.clip((u - tip) / (1 - tip), 0, 1))
            tone = .62 + .34 * v - .50 * near(v + .05, .11) * (layer < 2) - .85 * smooth(.78, 1.0, edge) * (v < .75) + .45 * smooth(.30, .80, u) * (layer > 0) - .45 * (layer > 0) * smooth(.5, 0, u)
            split = np.abs(((u * 7 + j * 1.7) % 4.3) - np.abs(v) * .8) < .09
            add(put(p), put(nr, True), "feather", np.broadcast_to(np.clip(tone, -.3, 1.05), z.shape), ~(split & (layer == 0) & (u > .45)))
        thick = .036 * np.interp(np.linspace(0, 1, 200), [0, .3, .6, 1], [1.0, .95, .75, .35])
        q, nr = tube(put(np.concatenate([curve - f32([0, .008]), np.full((200, 1), .046)], 1)), thick * self.wing_size, 18)
        scales = ridge(np.linspace(0, 1, 200)[:, None] * 44 + 1.5 * (np.arange(18)[None] % 6 > 2))
        add(q, nr, "feather", .58 + .36 * scales)

@actor("feathers")
class Feathers(Actor):
    paints = ("feather",)
    count: int = param(7, "loose feathers", limits=(1, 40))
    spread: list = param([3.5, 2], "[x, y] scatter around at")
    fall: float = param(.6, "units per second", limits=(0, 5))

    def draw(self, scene, t):
        """size = length of a feather; one lets go at a time during enter."""
        m = max(int(self.size * scene.px * 1.8), 12)
        u, v = np.meshgrid(np.linspace(0, 1, m), np.linspace(-1, 1, max(m // 3, 7)), indexing="ij")
        half = .13 * np.sqrt(np.clip(np.sin(np.pi * np.clip((u - .14) / .86, 0, 1) ** .75), 0, 1)) + .012 * (u < .2)
        flat = np.stack([v * half + .10 * (u - .5) ** 2, u - .5, .35 * (u - .5) ** 2 - .8 * (v * half) ** 2], -1)
        tone = .85 - .45 * np.exp(-(v / .10) ** 2) - .25 * (np.abs(v) > .8)
        for k in range(self.count):
            r = np.random.default_rng([self.seed, k])
            a = t - (self.enter[0] + (self.enter[1] - self.enter[0]) * k / self.count)
            if a <= 0:
                continue
            w = a * r.uniform(.9, 1.3) + r.random() * TAU
            turn = turn_about([0, 0, 1], .9 * math.sin(w) + r.uniform(-1, 1)) @ turn_about([1, .3, 0], .6 * math.cos(w * .8)) @ turn_about([0, 1, 0], .5 * math.sin(w * .6))
            c = point(self.at) + f32([r.uniform(-1, 1) * self.spread[0] + .8 * math.sin(w), r.uniform(-1, 1) * self.spread[1] - self.fall * a - .12 * math.cos(2 * w), r.uniform(-1, 1)])
            q = f32(flat) @ turn * self.size * r.uniform(.6, 1) * float(smooth(0, .8, a)) + c
            split = np.abs(((u * 8 + k) % 3.7) - np.abs(v) * .9) < .09
            scene.add(q, sheet_normals(q), "feather", tone, ~(split & (u > .3)) & (half > .004))


add_collection("figures", {
    "angel": dict(type="figure", at=[0, .2, 0], size=7.4, stance="crossed arms", build=.2, halo=1, spread=.12, yaw=-6),
    "praying angel": dict(type="figure", at=[0, .2, 0], size=7.2, stance="pray", build=.2, spread=.25, yaw=-32, halo=1),
    "angel with open arms": dict(type="figure", at=[0, -.2, 0], size=5.0, stance="arms open", build=.2, spread=.62, halo=1),
    "angel in flight": dict(type="figure", at=[0, .3, 0], size=4.6, stance="fly", clothes="robe", build=.2, spread=.85, flap=.35),
    "falling angel": dict(type="figure", at=[-.4, -.6, 0], size=5.2, stance="fall", clothes="wrap", build=.7, spread=.62, flap=.12, lost=.06, angle=152, yaw=-28, gust=2.2, hair_style="short"),
    "fallen angel": dict(type="figure", at=[.2, -2.4, 0], size=6.8, stance="collapse", clothes="wrap", build=.7, spread=.35, lost=.12, flap=.02, yaw=-52, hair_style="short"),
    "hooded figure": dict(type="figure", at=[0, .2, 0], size=7.2, stance="stand", clothes="robe", wings="none", hair_style="hood", cape=.95),
    "falling feathers": dict(type="feathers", at=[0, 4, 1], size=1.1, count=7, enter=[1, 8]),
}, "Figures", "a skeleton you can pose, with wings and clothes to choose from")
