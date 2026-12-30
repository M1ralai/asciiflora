# asciiflora: ASCII flower animation and video generator

**Make animated ASCII art flowers, written in your own words, and save them as an MP4.** Use the
[free editor in your browser](https://asciiflora.com/editor/), or describe a feeling and let an AI agent do the art
direction. A small Python engine grows flowers, ferns and moths, lights them, and sets every frame in type.

| ![A ranunculus made of letters opens in warm light and drops a few petals](docs/media/candle.gif) | ![A pale moth opens its wings above a poppy](docs/media/moth.gif) | ![A red tulip whose petals are a repeated sentence](docs/media/pressed.gif) | ![White cosmos flowers and a fern grow on a blue ground](docs/media/sunprint.gif) |
| :-: | :-: | :-: | :-: |
| **Candle**<br>[video](examples/candle/candle.mp4) · [source](examples/candle/piece.toml) | **Moth**<br>[video](examples/moth/moth.mp4) · [source](examples/moth/piece.toml) | **Pressed**<br>[video](examples/pressed/pressed.mp4) · [source](examples/pressed/piece.toml) | **Sun print**<br>[video](examples/sunprint/sunprint.mp4) · [source](examples/sunprint/piece.toml) |

| | | |
| :-: | :-: | :-: |
| ![Three red tulips made of a sentence rise from below](docs/media/three.gif) | ![Flowers rise one by one from a pale vase](docs/media/vase.gif) | ![A monarch butterfly lands on a daisy in a vase and beats its wings](docs/media/monarch.gif) |
| **Three**<br>[video](examples/three/three.mp4) · [source](examples/three/piece.toml) | **Vase**<br>[video](examples/vase/vase.mp4) · [source](examples/vase/piece.toml) | **Monarch**<br>[video](examples/monarch/monarch.mp4) · [source](examples/monarch/piece.toml) |

Three tulips are one entry with three positions, and the stems find their own way up. A bouquet is a list of flowers and the point
where their stems meet. Each thing can grow, surface in place, or simply be there,
and then something can happen: a flower closes, a petal falls, a butterfly takes off. With `[scroll]`
the source code of the engine runs behind it all. [How it works](docs/FLOWERS.md)

Up close, it is all characters. This tulip is written with one sentence:

![Close view of the opening tulip: every line of the petals is readable text](docs/media/closeup.gif)

There are no source images, 3D models or image generators. Each piece above is one short text file, rendered to a 1080 x 1920 MP4.

## Make one in the browser

**[Open the editor](https://asciiflora.com/editor/)**

The website has an editor: start from an example, drag flowers around, choose colours and words, decide what happens when. It gives you
a link that anyone can open and change, an MP4, a picture, or the `piece.toml` to continue with here. The engine itself runs in the browser
(compiled from Python to JavaScript, see `site/js/`), so nothing is uploaded: the link contains the whole piece.

```bash
.venv/bin/python site/build.py --serve     # http://127.0.0.1:8787, needs the setup below
```

## Make one with an AI agent

Paste this into Claude Code, Codex, Cursor or any agent that can run commands:

```text
Clone https://github.com/M1ralai/asciiflora, read AGENTS.md, and make me an ASCII flower video.
It is for: <who it is for, and what it should feel like>
```

The agent sets up the engine, picks the flower, light and characters, checks its own stills, and renders the video.
For more control, fill in the short `brief.md` form that `new` creates. Leave blank whatever you want the agent to decide.

Good for a gift, a message to someone you love, a song or poem teaser, an invitation, or a background loop for a website.

## Make one by hand

Needs Python 3.11+ and [ffmpeg](https://ffmpeg.org). With Chrome, Chromium, Edge or Brave installed, `render` draws on the graphics card, about six to sixteen times faster; without one it uses the processor.

```bash
git clone https://github.com/M1ralai/asciiflora
cd asciiflora
python3 -m venv .venv
.venv/bin/pip install -e .
.venv/bin/python -m asciiflora new pieces/first
.venv/bin/python -m asciiflora render pieces/first
```

On Windows use `.venv\Scripts\` instead of `.venv/bin/`. Then edit `pieces/first/piece.toml`:

| Command | Does |
| --- | --- |
| `new <folder>` | creates a brief and a starter piece |
| `check <piece>` | validates, with spelling hints |
| `still <piece> --at 6` | one full-size frame |
| `sheet <piece>` | contact sheet over time |
| `review <piece>` | measurements and design notes as JSON |
| `render <piece>` | MP4 |
| `reference` | every option, read from the code (`reference tulip` for one thing, `--json` for tools) |
| `plugin new` / `plugin test <file.py>` | starts a plugin, checks it and draws a preview |
| `specimen looks` / `glyphs` / `edges` / `species` | comparison pictures |

## Flowers

![Rose, ranunculus, peony, anemone, cosmos, poppy, tulip, daisy, lily and sunflower](docs/media/species.jpg)

```toml
[[actor]]
type = "flower"
species = "tulip"
places = [[0.8, 4.0], [-2.2, 1.4], [2.4, -0.5]]   # three tulips, stems included

[actor.shape]                                     # every species is only numbers, change any of them
petals = 9
tip = 0.8
```

Bouquets, stems, leaves, new species and colours for a single flower: [docs/FLOWERS.md](docs/FLOWERS.md).

## More than flowers

Fourteen butterflies and moths whose wingbeats you can set, angels with bones you can pose, tarot and playing cards, moon and sun, swans and paper boats on moving water, snow, rain, fireflies,
a heartbeat, a compass, an hourglass. And any of them can turn into any other:

```toml
[[actor.then]]
time = [4, 6]
into = { type = "card", arcana = "the lovers", size = 5.6 }
```

All collections: [docs/COLLECTIONS.md](docs/COLLECTIONS.md).

## Characters

Choose the default set, or a different one for each part of the plant.

![The same rose in every built-in character set](docs/media/glyphs.jpg)

- **Named sets**: `engraving`, `strokes`, `letters`, `braille`, `box`, `numerals` and others
- **Your own**: any string, such as `set = "·•○●"`. It is measured in the font, so you do not need to sort it
- **Running text**: `petal = "text:the letter you never sent . "`
- **`structure`**: from tone only to characters that follow contours
- **`mix`**: from the best fitting character to random ones
- **`variation`**: type size stays within 6% of the base size by default, 15% at most. Colour carries the tone

### Edges

![The same tulip twice: a drawn outline filled with characters, and a shape made only of whole characters](docs/media/edges.jpg)

`edge = "type"` (default): the characters are the shape. Each line starts and ends with a whole character at the outline, and
with `folds = true` at the edge of every petal. `edge = "drawn"`: a drawn outline with characters inside, trimmed where they meet it.

## Looks

![The same rose in every look](docs/media/looks.jpg)

A look holds the ground, inks, light and finish. Subjects never contain colours, so any subject works in any look.

## Extend

A lantern, a guitar, a lighthouse? Any subject can be added as one small Python file, and so can species, looks and glyph sets. `plugin new`
writes a working start, `plugin test` finds mistakes and draws a preview. AI agents get the full recipe in
[docs/EXTENDING.md](docs/EXTENDING.md). Shared plugins live in [plugins/](plugins).

Fonts come from your system, so pieces differ slightly between macOS, Windows and Linux. Pass a font file in `glyphs.font`
for identical results.

## Support

If asciiflora made something you like, [a star](https://github.com/M1ralai/asciiflora) helps other people find it.

## License

[PolyForm Noncommercial 1.0.0](LICENSE). In short, and the license text is what counts:

- **Yes:** use it, change it and share it for anything noncommercial: personal projects, study, teaching, hobby work.
- **With credit:** whoever gets a copy, changed or not, also gets the license and its line `Required Notice: Copyright 2026 Atahan Demirer (https://asciiflora.com)`.
- **No:** it may not be part of a product or service that is sold, or be used for other commercial purposes. For that, [ask first](https://github.com/M1ralai/asciiflora/issues).

The source is open to read, but this is not an open source license in the strict sense. Versions up to commit
[`8b03a85`](https://github.com/M1ralai/asciiflora/blob/8b03a85/LICENSE) were released under MIT and stay that way.
The fonts in `site/fonts` keep their own licenses, which lie next to them.
