# Flowers: place, repeat and reshape them

Every value here is optional. `python -m glyphgarden reference flower` prints the full list with ranges.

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
