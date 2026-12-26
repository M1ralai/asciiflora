"""A sitting cat, seen from behind. Use it with plugins = ["cat.py"] and [[actor]] type = "cat"."""
from asciiflora.extend import *

@actor("cat")
class Cat(Actor):
    paints = ("wing",)
    habit = "still"                        # it was here before you; only the tail moves, until [[actor.then]] says otherwise
    tail: float = param(1.0, "how far the tail swings")
    look: float = param(0.0, "turns the head, degrees: 50 = to the right, -50 = to the left")
    tilt: float = param(0.0, "tips the head to the side, degrees: 15 = right ear down")

    def draw(self, scene, t):
        g = self.progress(t)
        if g <= .02:
            return
        n = int(self.size * scene.px * 2)
        put = lambda p: p * self.size * f32([1, g, 1]) + f32(self.at)
        def blob(center, radii, tone):
            p, nr = ellipsoid(radii, n)
            scene.add(put(p + f32(center)), nr, "wing", tone + .1 * np.sin(p[..., 1] * 30))
        blob([0, 0, 0], [.62, .85, .5], .45)
        blob([0, -.45, .05], [.78, .5, .55], .4)
        turn = turn_about([0, 1, 0], -math.radians(self.look)) @ turn_about([0, 0, 1], -math.radians(self.tilt))
        neck = f32([0, .8, .05])
        def head(p, nr, tone):
            scene.add(put((p - neck) @ turn + neck), nr @ turn, "wing", tone)
        p, nr = ellipsoid([.42, .37, .38], n)
        head(p + f32([0, 1.0, .05]), nr, .55 + .1 * np.sin(p[..., 1] * 30))
        p, nr = ellipsoid([.17, .13, .18], n // 2)
        head(p + f32([0, .93, -.34]), nr, .7)      # the muzzle: hidden until the cat looks to the side
        for s in (-1, 1):
            v, u = np.meshgrid(np.linspace(-1, 1, n), np.linspace(0, 1, n), indexing="ij")
            ear = f32(np.stack([s * .26 + v * .17 * (1 - u) + s * .06 * u, 1.24 + u * .34, .05 + .05 * (1 - v ** 2)], -1))
            for back in (0, .12):                  # two sheets, so an ear seen from the side still has a width
                head(ear - f32([0, 0, back]) * (1 - u[..., None]), sheet_normals(ear), .7)
        w = .15 * self.tail * math.sin(t * 1.5)
        c = spline([[.5, -.8, .3], [1.05, -.75, .4], [1.3, -.3, .3], [1.15 + w, .15, .2], [1.35 + 2 * w, .45, .2]], 400)
        p, nr = tube(c, np.linspace(.12, .07, 400), 40)
        scene.add(put(p), nr, "wing", .5)


add_collection("animals", {"cat": dict(type="cat", at=[-1.6, -4.8, 0], size=2.2)})
