# Collections, and turning one thing into another

Everything that can stand in a picture belongs to a collection. A collection is a group of plugins with ready-made starting points, and the
editor shows each one as a bar that opens. In a `piece.toml`, name the file once and use the type:

```toml
[piece]
plugins = ["cards.py", "figures.py"]     # flowers, ferns, butterflies, petals and motes need no plugin

[[actor]]
type = "card"
arcana = "the lovers"
size = 5.6
```

| Collection | File | Types |
| --- | --- | --- |
| Flowers | built in, `vase.py` | `flower` `fern` `leaf` `branch` `petals` `vase` |
| Figures | `figures.py` | `figure` (angels, falling angel, hooded figure), `feathers` |
| Cards | `cards.py` | `card` (tarot, playing card, theme card), `cards` (falling, fan, wall, stack, circle) |
| Symbols | `symbols.py` | `heartbeat` `yinyang` `hourglass` `compass` |
| Sky | `sky.py` | `moon` `sun` `stars` |
| Water | `water.py` | `water` `boat` `swan` |
| Weather and backgrounds | `weather.py`, `cards.py`, built in | `snow` `rain` `fireflies` `motes`, `cards` as a wall or as rain |
| Butterflies | built in | `butterfly` with fourteen kinds, see below |

`python -m asciiflora reference card` lists every setting of a type, `reference cards` the ready-made items of a collection as TOML.

## One thing turns into another

Any thing can become any other thing. It is an event with `into`:

```toml
[[actor]]
type = "flower"
species = "rose"
at = [0, 1]
enter = [0, 3]

[[actor.then]]
time = [4, 6]                            # the change takes two seconds
into = { type = "butterfly", size = 3 }

[[actor.then]]
time = [6.5, 8]                          # from here on, events belong to the butterfly
at = [2, 5]

[[actor.then]]
time = [9, 10.5]
into = { type = "card", arcana = "the star", at = [0, 0], size = 5.6 }
```

- The characters of the first travel to the second. A long `time` looks like dust that gathers, half a second like a blink.
- `into` takes the settings of the new type. It starts where the old thing was unless it has its own `at`.
- Beside `into` there are only `time` and `ease` (`linear` by default). Two changes cannot overlap.
- In a group, a shared `then` runs through the copies with `stagger`; `[[actor.each.then]]` changes one copy.
- `into` cannot contain `places`, `each` or `then`. Write later events as further blocks.
- Name the plugins of both things in `piece.plugins`.
- Leave at least a second in which the new thing can be looked at. Things of similar size change best.

## Figures have bones

`stance` is the starting position: `stand`, `defiant`, `arms open`, `crossed arms`, `pray`, `kneel`, `collapse`, `sit`, `brood`, `fall`, `fly`. `pose` adds degrees to single bones,
and events can change them. In the editor, drag the joints.

```toml
[[actor]]
type = "figure"
stance = "stand"
clothes = "coat"                         # robe, wrap, suit, coat
wings = "feathers"                       # none, feathers
dark = 1                                 # black wings and clothes, on paper looks too
build = 0.8                              # 0 = slender, 1 = muscular. `rock = 1` puts a rock under a sitting figure (sit, brood)
size = 4
pose = { head_fwd = 20 }

[actor.colors]
feather = ["#15131a", "#5b5566", "#cfc6cf"]
cloth = ["#141217", "#46424f", "#a59dab"]

[[actor.then]]
time = [4, 5.5]
pose = { arm_right = 110, elbow_right = 20 }
spread = 1.15
```

Bones: `torso` `torso_fwd` `head` `head_fwd` `head_turn`, and for `_left` and `_right`: `arm` `elbow` `leg` `knee` (sideways), the same with `_fwd` at
the end (towards you), and `wing`.

## Things that turn in space

Cards, moon, sun, yin yang, hourglass, compass, boat, swan and figures have `yaw` (to the side), `pitch` (forwards) and `spin` (keeps turning).
The needle of the compass is a number of its own: `needle = 90` points east, and an event with `ease = "spring"` lets it swing in.

## Butterflies and how they beat their wings

`kind_of`: `butterfly`, `monarch`, `swallowtail`, `blue morpho`, `peacock`, `admiral`, `birdwing`, `cabbage white`, `glasswing`, `owl butterfly`, and the moths `moth`, `luna moth`,
`atlas moth`, `death's-head moth`. The kind is the shape and the pattern; `reference butterflies` prints each with its natural colours (`wing`, `wing_alt`, `body`).

```toml
[[actor]]
type = "butterfly"
kind_of = "monarch"
at = [0, 2, 1.4]
size = 3
flap = 1                                 # 0 sits and breathes, .35 flutters, 1 flies on the spot
beat = 2.6                               # wingbeats per second. Small ones 4, large ones 1.5
stroke = 110                             # how far the wings swing, degrees
glide = 0.3                              # share of the time it sails on still wings
bob = 0.05                               # the body rises and sinks with every beat
roam = 1.5                               # flutters about around its place
enter = [0.5, 2.5]
[actor.colors]
wing = ["#2a1a14", "#d2601a", "#ffb04a"]
wing_alt = ["#8a8378", "#f3ecdd"]
[[actor.then]]                           # it sits down
time = [6, 7.5]
flap = 0
roam = 0
```

At rest, `rest` is how far the wings are folded, `breathe` how far they open and close, `tempo` how often. `beat` and `tempo` cannot change in an event; `flap` can.

## A few that need a word

- **Theme card**: `deck = "theme"` with `title`, `emblem`, `number` and up to five lines in `words`. `"patience: 7"` becomes a row of ten dots. Every word and every bar is yours;
  in the editor each line has its own name and slider.
- **Playing card**: `deck = "playing"`, `face = "queen of hearts"`, `night = false` for a white card. `flipped = 1` in an event turns it over.
- **Heartbeat**: `rate` in beats per minute, `amplitude`, and `quicken = [4, 8, 120]`: between second 4 and 8 it speeds up to 120.
- **Water**: give `water` and what floats on it the same `waves`, and they move together. `drops` sends out rings.
- **Black and white swans**: two swans with `neck = 0.85`, one with `yaw = 180`, make a heart with their necks.
- **Backgrounds** go behind the subject by themselves. `quiet` on `cards` makes them step back.
