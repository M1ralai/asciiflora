"""A vase for bouquets. Use it with plugins = ["vase.py"] and [[actor]] type = "vase"."""
from asciiflora.extend import *

add_material("clay", like="body")          # its own colours: [look.materials] clay = [...], otherwise those of body

PROFILES = {                               # [radius, height] from bottom to top, for size = 1
    "round": [[.02, 0], [.42, .01], [.62, .35], [.66, .70], [.42, 1.10], [.30, 1.35], [.38, 1.55]],
    "tall": [[.02, 0], [.34, .01], [.40, .60], [.44, 1.30], [.36, 1.90], [.32, 2.10], [.38, 2.25]],
    "bowl": [[.02, 0], [.40, .01], [.80, .30], [1.0, .75], [1.02, .85]],
}


@actor("vase")
class Vase(Actor):
    paints = ("clay",)
    habit = "still"                        # a vase does not grow: it stands there from the first frame
    form: str = param("round", "outline", PROFILES)
    rings: int = param(3, "painted rings, 0 = plain")

    def draw(self, scene, t):
        """at = middle of the foot, size = scale."""
        g = self.progress(t)
        if g <= .02:
            return
        around = int(self.size * scene.px * 6)                       # about one point per pixel, all the way round
        p, n = revolve(PROFILES[self.form], around, around // 2)
        u = np.linspace(0, 1, len(p))[:, None]                       # 0 foot, 1 lip
        paint = np.exp(-((u * self.rings % 1 - .5) / .08) ** 2) * (self.rings > 0) * (u > .15)
        scene.add(p * f32([1, g, 1]) * self.size + f32(self.at), n, "clay", .55 - .35 * paint)


add_collection("flowers", {"vase": dict(type="vase", at=[0, -6.9, 0], size=2.4)})
