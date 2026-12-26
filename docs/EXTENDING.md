# Extending

## A new subject, as a plugin

Put a file next to `piece.toml` and list it under `[piece]` as `plugins = ["lantern.py"]`.

```python
import numpy as np
from glyphgarden.actors import Actor, actor, param
from glyphgarden.mathx import f32, sheet_normals

@actor("lantern")                      # type = "lantern" in piece.toml
class Lantern(Actor):                  # inherits at, size, enter, seed
    ribs: int = param(12, "number of paper folds")   # documented and validated automatically

    def draw(self, scene, t):
        g = self.progress(t)           # eased 0..1 over `enter`
        if g <= 0:
            return
        n = int(self.size * scene.px * 2.5)          # enough points to cover the surface
        a, v = np.meshgrid(np.linspace(0, 2 * np.pi, n), np.linspace(-1, 1, n), indexing="ij")
        r = np.sqrt(1 - (v * .92) ** 2) * (1 + .03 * np.cos(a * self.ribs))
        p = f32(np.stack([r * np.cos(a), v * g, r * np.sin(a)], -1)) * self.size + f32(self.at)
        scene.add(p, sheet_normals(p), "petal_alt", .5 + .4 * np.cos(a * self.ribs))
```

`scene.add(points, normals, material, tone)` takes any `(..., 3)` arrays. Tone 0..1 is the dark to light position within the
material. Light, shadow, colour and characters are applied for you. If you see holes, add points.

Materials: `petal petal_alt core stem leaf wing body mote`. Reuse the closest one.

## A new look

Copy an entry in `glyphgarden/looks.py`, or override values in the piece:

```toml
[look]
name = "nocturne"
ground = "#101418"
[look.materials]
petal = ["#3a2f45", "#a08fb0", "#efe9ee"]   # dark to light
[look.light]
key = [-0.8, 0.5, 0.3]                      # lamp direction: x right, y up, z towards the viewer
[look.finish]
wash = 0.1                                  # underpainting, only used with glyphs.edge = "drawn"
```

`mode = "light"` sets luminous characters on a dark ground, `mode = "ink"` sets printed characters on paper.

## New characters

No code needed. Every string is a set, measured in the chosen font:

```toml
[glyphs]
set = "·•○◎●"
font = "mono"                 # or a path to a .ttf / .otf file
[glyphs.materials]
petal = "text:the letter you never sent . "
stem = "strokes"
```
