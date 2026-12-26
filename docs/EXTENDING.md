# Extending

Everything in the engine is looked up by name, and a plugin can add names of every kind: actors, species, looks, glyph sets and
materials. A plugin is one Python file. The engine never needs to change for a new subject.

**First check that you need code.** A new flower is usually [`[actor.shape]`](FLOWERS.md), a new palette is `[look.materials]`, and
new characters are just a string.

## Write a plugin in four steps

1. `python -m asciiflora plugin new pieces/<name>/lantern.py` creates a working file.
2. Edit `draw`. Build the shape from simple surfaces, see the table below.
3. `python -m asciiflora plugin test pieces/<name>/lantern.py` checks it and draws a preview. **Look at the picture**, then repeat.
4. In `piece.toml`: `plugins = ["lantern.py"]` under `[piece]`, and `[[actor]]` with `type = "lantern"`.

The file sits next to `piece.toml`. Plugins useful to everybody go into `plugins/` and are found from any piece, like `vase.py` and `cards.py`. [COLLECTIONS.md](COLLECTIONS.md) lists them.

## A complete example

```python
from asciiflora.extend import *       # Actor, actor, param, numpy as np, math and all helpers below

@actor("lantern")                      # type = "lantern" in piece.toml
class Lantern(Actor):                  # already has: at, size, enter, seed, breeze, entrance, alive
    habit = "grow"                     # how it arrives unless the piece says otherwise: grow, appear or still
    ribs: int = param(12, "number of paper folds")   # documented and validated automatically

    def draw(self, scene, t):
        g = self.progress(t)           # 0..1 over `enter`, eased
        if g <= 0:
            return
        n = int(self.size * scene.px * 4)            # enough points to cover the surface
        p, normals = revolve([[.3, -1], [.9, -.4], [.9, .4], [.3, 1]], n)
        a = np.arctan2(p[..., 2], p[..., 0])
        p = p * (1 + .03 * np.cos(a * self.ribs))[..., None] * f32([1, g, 1])
        p = p * self.size + f32(self.at)             # shape around the origin first, then scale and place
        scene.add(sway(p, t, self.wind), normals, "petal_alt", .5 + .4 * np.cos(a * self.ribs))
```

`habit = "still"` is right for things that do not grow, like furniture or a stone. Write `draw` with `progress` anyway: people can still
choose `entrance = "grow"`, and the engine takes care of the other two.

Every number you declare with `param` can be changed by `[[actor.then]]`, without any work on your side: `plugins/symbols.py` has a compass with a `needle`,
and the piece decides when it swings. So offer poses as numbers, not as clips. `[actor.motion]` works too. If your subject stands on
something, add `def held(self): return point(self.at), self.size` (its foot and its height) so that `sway` bends it instead of sliding it.

`places`, `each`, `stagger`, `vary`, `colors`, `glyphs`, `entrance`, `alive`, `motion` and `then` work for it at once, without any code.

## A collection, and things that turn in space

A plugin file can hold several actors and put ready-made items on the menu of the editor. Several files may add to the same collection.

```python
from asciiflora.extend import *

add_material("tin", like="stem")

@actor("coin")
class Coin(Solid):                     # Solid adds yaw, pitch and spin
    paints = ("tin",)                  # its materials, the main one first: the editor offers their colours
    worn: float = param(.2, "how smooth it has become", limits=(0, 1))       # limits make the slider in the editor

    def draw(self, scene, t):
        p, n = ellipsoid([1, 1, .12], int(self.size * scene.px * 2.4))
        ring = np.exp(-((np.hypot(p[..., 0], p[..., 1]) - .82) / .04) ** 2) * (1 - self.worn)
        self.put(scene, t, p, n, "tin", .7 - .5 * ring)                      # built around the origin with size 1

add_collection("symbols", {"coin": dict(type="coin", size=2.0), "old coin": dict(type="coin", size=2.0, worn=.9)})
```

Such an item can turn into any other, and any other into it, without any work on your side. For a flat print or a disc that should keep its
brightness however it is turned, use `self.painted(t, level)` as normals. `scene.glow(level, material)` gives normals, material and tone for something
that should stand out on dark and on paper looks alike.

## How drawing works

You add points. The engine finds what is in front, lights it, colours it and sets it in characters.

`scene.add(points, normals, material, tone)`
- **points**, **normals**: arrays shaped `(..., 3)`. x right, y up, z towards the viewer. The frame is 10 wide, 17.8 tall, origin in the centre.
- **material**: `petal petal_alt core stem leaf wing body mote`, or your own from `add_material`. Never a colour: the look decides that.
- **tone**: number or array, 0 dark to 1 light. Use it for pattern (stripes, spots, veins), not for shadows, those are computed.

| Shape | Use |
| --- | --- |
| Body, head, fruit, stone | `ellipsoid([rx, ry, rz], n)` -> points, normals |
| Vase, lamp, bottle, candle, bell | `revolve([[radius, height], ...], n)` -> points, normals |
| Stem, tail, leg, whisker, wire | `tube(spline([[x, y, z], ...], 300), radius, 12)` -> points, normals. radius may be an array |
| Petal, ear, wing, sail, paper | your own grid from `np.meshgrid`, then `sheet_normals(p)` |
| Leaf | `leaf(scene, at, direction, size, grow, t, self.wind, "ovate")` draws it for you |
| Turn a shape to face a direction | `p @ frame_of(direction, spin)`: local z points along direction. Turn the normals too |

| Movement | Use |
| --- | --- |
| Arrive | `self.progress(t)`, or `self.progress(t, .5, 1)` for only the second half of `enter` |
| Breeze | `sway(p, t, self.wind)` |
| Breathing, blinking | any function of `t`, such as `.5 + .5 * math.sin(t * 1.2 + self.seed)` |

Also there: `self.stage` (`left right bottom top` of the visible area), `self.group` and `self.index` (positions of all copies, and which one
this is), `scene.px` (pixels per unit), `smooth ease lerp span unit point bezier`.

Fixed random values and geometry that never changes belong in `prepare`:

```python
    def prepare(self, wind):
        super().prepare(wind)                        # sets self.wind and self.rng
        self.spots = self.rng.uniform(-1, 1, (20, 3))
```

`param(default, help, choices=("a", "b"), vary=.1)`: `vary` lets copies differ, by a share for numbers and an amount for lists.

## Rules, and what goes wrong without them

| Rule | Otherwise |
| --- | --- |
| The picture depends only on `t` and the parameters. No `self.x += ...` in `draw`, no `random` | flicker, because frames are drawn in parallel |
| Scale point counts with `self.size * scene.px` | holes in large shapes, slow small ones |
| Return early while progress is 0 | the subject is there before its entrance |
| Shape around the origin, radius about 1, then `* self.size + f32(self.at)` | `size` and `places` do not work |
| numpy instead of loops over points | minutes per frame |
| Few, large, recognisable forms. The outline must say what it is | a grey blob: characters cannot show small detail |

`plugin test` finds most of these. It cannot tell whether the lantern looks like a lantern. Only the picture can.

## Species, looks, glyph sets and materials from a plugin

```python
add_species("starflower", based_on="cosmos", petals=13, tip=.9)
add_look("dusk", based_on="nocturne", ground="#1a1420", note="Last light.", materials={"petal": ["#4a2f45", "#c08fa8", "#f3e2e6"]})
add_glyph_set("runes", "ᚠᚢᚦᚨᚱᚲ·:")       # needs a font that has them, set glyphs.font
add_material("clay", like="body")        # then [look.materials] clay = [...] and [glyphs.materials] clay = "..." work
```

## A new look, without code

Override values in the piece:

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

## New characters, without code

Every string is a set, measured in the chosen font:

```toml
[glyphs]
set = "·•○◎●"
font = "mono"                 # or a path to a .ttf / .otf file
[glyphs.materials]
petal = "text:the letter you never sent . "
stem = "strokes"
```
