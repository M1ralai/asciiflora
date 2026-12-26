# Flowers: place, repeat and reshape them

Every value here is optional. `python -m asciiflora reference flower` prints the full list with ranges.

## Several flowers at once

Give positions. The frame is 10 units wide and 17.8 tall, `[0, 0]` is the centre, y goes up. Each stem rises from below the frame
by itself, and the stems of one group lean together.

```toml
[[actor]]
type = "flower"
species = "tulip"
places = [[0.8, 4.0], [-2.2, 1.4], [2.4, -0.5]]
size = 2.3
```

- The first copy is exactly as written. The others differ slightly in size, direction, opening and bend. `vary = 0` makes them
  identical, `vary = 2` makes them wilder.
- They arrive one after another: `stagger = 0.6` seconds apart.

To control each one, use `[[actor.each]]`. A table may override **any** parameter, and what it states is never varied:

```toml
[[actor]]
type = "flower"
size = 1.6
[[actor.each]]
species = "peony"
at = [0, 1.5, 1]                       # a third number moves it towards the viewer
size = 2.2
[[actor.each]]
species = "lily"
at = [2.2, 3.6]
colors.petal = ["#6e3a2a", "#d8875f", "#f7c9a0"]
```

`places` and `each` work for every actor, including butterflies, leaves and your own plugins.

## How things arrive, and whether they move

Works for every actor, plugins included:

| `entrance` | What happens |
| --- | --- |
| `"grow"` | opens and moves in its own way during `enter`. Flowers, ferns, leaves, butterflies |
| `"appear"` | fully formed, surfaces in place during `enter`, character by character |
| `"still"` | there from the first frame, `enter` is ignored. The vase |
| `"auto"` | the default: whatever suits the actor |

`alive = false` stops all movement once the actor has arrived: no wind, no breathing. A pressed flower is `entrance = "appear"` with
`alive = false`. A butterfly that is already there but moves its wings is `entrance = "still"`, `alive = true`.

Let something still hold the frame while one thing grows. `examples/monarch` does it with a vase.

## How things keep moving

`[actor.motion]` works for every actor, in groups also per flower under `[actor.each.motion]`. Amounts add up; leave out what you do not need.

```toml
[actor.motion]
sway = 0.4       # swings from side to side, held at the foot
jiggle = 0.08    # quick soft tremble
nod = 8          # the head tips forwards and back, degrees
turn = 10        # turns around its own axis, degrees
float = 0.2      # rises and sinks
breathe = 0.04   # swells and shrinks, share of its size
speed = 1.0      # of all of it, the breeze included
```

`piece.wind` is the air everyone shares, `breeze` is how much of it one actor feels, `motion` is its own character. Two kinds of movement are
usually enough, and small numbers look more alive than large ones.

## Events: and then...

`[[actor.then]]` moves any parameter to a new value at a given time. Write as many as you like, they happen in order of time.

```toml
[[actor]]
type = "flower"
species = "tulip"
at = [0, 2, 0]
[[actor.then]]
time = [6, 8]            # start and end, in seconds
open = 0.1               # it closes
[[actor.then]]
time = [8, 9]
size = 2.4
ease = "spring"          # soft (default), linear, snap or spring
[[actor.then]]
time = [9, 12]
shed = 5                 # five petals fall, one after another
[[actor.then]]
time = [10, 11]
colors = { petal = ["#3a1420", "#c9a4a0"] }
```

- **What can change:** every number and position in `reference flower`, single keys of `shape` and `motion` (`motion = { jiggle = 0.2 }`), and
  `colors`. `root`, `tie` and other positions that are empty by default need a starting value first. Not: words such as `species`, whole numbers such as `leaves` or `petals`, and `motion.speed`.
- `back = true` goes there and returns within the time: a nod, a shiver, a glance.
- `visible = 0` dissolves the actor into nothing, `visible = 1` brings it back.
- A change starts from wherever the last one ended. Without `back` it stays.
- In a group, a shared event runs through the flowers with `stagger`. Under `[[actor.each]]`, `[[actor.each.then]]` belongs to that flower only
  and its times are exact.
- `at` moves the blossom; the foot of an automatic stem follows part of the way. Set `root` to keep it planted.

One event is a surprise, three are a story, eight are noise. Leave a second of quiet before the first.

## Stems and leaves

| Want | Write |
| --- | --- |
| Automatic stem from below | nothing, it is the default |
| Only the blossom, for close-ups | `stem = "none"` |
| A stem that starts at a given point | `root = [-0.6, -9.8]` |
| A bouquet whose stems cross at one point | `tie = [0.3, -4.6]` |
| A bouquet in a vase | `tie` at the neck, `root` inside the vase. See `examples/vase` |
| Curve, thickness | `bend = 1.2`, `stem_width = 1.3` |
| Number of leaves, or exact places | `leaves = 3`, or `leaf_at = [0.2, 0.55]` (0 root, 1 flower) |
| Leaf form | `leaf_shape`, `leaf_size`, `leaf_width`, `leaf_lift` |

Loose greenery: actors `leaf`, `branch` (give it points to pass `through`) and `fern`.

## Shape of the blossom

![Every built-in species](media/species.jpg)

A species is only a set of numbers. Change any of them under `[actor.shape]`:

```toml
[[actor]]
type = "flower"
species = "cosmos"
[actor.shape]
petals = 13
width = 0.2                # one number for all petals
length = [0.7, 1.2]        # or [heart, rim]: inner petals short, outer petals long
tip = 0.9                  # pointed
```

Use it more than once? Name it:

```toml
[species.starflower]
based_on = "cosmos"        # leave out to start from neutral values
petals = 13
tip = 0.9

[[actor]]
type = "flower"
species = "starflower"
```

`reference tulip` prints the numbers of a built-in species, a good start for a new one.

| To get | Change |
| --- | --- |
| Fuller, denser | `petals` up, `spiral = true` |
| Closed cup | `open` low (0.4), `cup` low |
| Flat, star-like | `open` near 1.5, `width` low |
| Bent back like a lily | `curl` above 1 |
| Pointed / heart-shaped petals | `tip` near 1 / `notch` near 0.3 |
| Crumpled paper | `ruffle` near 0.1 |
| Big centre / long threads | `heart` up / `stamens`, `stamen_length` |

## Colour and characters of one flower

`[look.materials]` and `[glyphs.materials]` apply to the whole piece. For a single actor or copy:

```toml
colors.petal = ["#5a1524", "#c2706b", "#f2d5cc"]      # dark to light
glyphs.petal = "text:her name . "
```
