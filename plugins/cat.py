"""A sitting cat, seen from behind. Use it with plugins = ["cat.py"] and [[actor]] type = "cat"."""
from glyphgarden.extend import *

@actor("cat")
class Cat(Actor):
    tail: float = param(1.0, "how far the tail swings")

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
        blob([0, 1.0, .05], [.42, .37, .38], .55)
        for s in (-1, 1):
            v, u = np.meshgrid(np.linspace(-1, 1, n), np.linspace(0, 1, n), indexing="ij")
            ear = f32(np.stack([s * .26 + v * .17 * (1 - u) + s * .06 * u, 1.24 + u * .34, .05 + .05 * (1 - v ** 2)], -1))
            scene.add(put(ear), sheet_normals(ear), "wing", .7)
        w = .15 * self.tail * math.sin(t * 1.5)
        c = spline([[.5, -.8, .3], [1.05, -.75, .4], [1.3, -.3, .3], [1.15 + w, .15, .2], [1.35 + 2 * w, .45, .2]], 400)
        p, nr = tube(c, np.linspace(.12, .07, 400), 40)
        scene.add(put(p), nr, "wing", .5)
