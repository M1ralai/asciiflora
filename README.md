# glyphgarden

**Make ASCII art flower videos by describing a feeling.** An AI agent does the art direction. A small Python engine grows
flowers, ferns and moths, lights them, and sets every frame in type.

| ![A ranunculus made of letters opens in warm light and drops a few petals](docs/media/candle.gif) | ![A pale moth opens its wings above a poppy](docs/media/moth.gif) | ![A red tulip whose petals are a repeated sentence](docs/media/pressed.gif) | ![White cosmos flowers and a fern grow on a blue ground](docs/media/sunprint.gif) |
| :-: | :-: | :-: | :-: |
| **Candle**<br>[video](examples/candle/candle.mp4) · [source](examples/candle/piece.toml) | **Moth**<br>[video](examples/moth/moth.mp4) · [source](examples/moth/piece.toml) | **Pressed**<br>[video](examples/pressed/pressed.mp4) · [source](examples/pressed/piece.toml) | **Sun print**<br>[video](examples/sunprint/sunprint.mp4) · [source](examples/sunprint/piece.toml) |

Up close, it is all characters. This tulip is written with one sentence:

![Close view of the opening tulip: every line of the petals is readable text](docs/media/closeup.gif)

There are no source images, 3D models or image generators. Each piece above is one short text file, rendered to a 1080 x 1920 MP4.

## Make one with an AI agent

Paste this into Claude Code, Codex, Cursor or any agent that can run commands:

```text
Clone https://github.com/M1ralai/glyphgarden, read AGENTS.md, and make me an ASCII flower video.
It is for: <who it is for, and what it should feel like>
```

The agent sets up the engine, picks the flower, light and characters, checks its own stills, and renders the video.
For more control, fill in the short `brief.md` form that `new` creates. Leave blank whatever you want the agent to decide.

Good for a gift, a message to someone you love, a song or poem teaser, an invitation, or a background loop for a website.

## Make one by hand

Needs Python 3.11+ and [ffmpeg](https://ffmpeg.org).

```bash
git clone https://github.com/M1ralai/glyphgarden
cd glyphgarden
python3 -m venv .venv
.venv/bin/pip install -e .
.venv/bin/python -m glyphgarden new pieces/first
.venv/bin/python -m glyphgarden render pieces/first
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
| `reference` | every option, read from the code (`--json` for tools) |
| `specimen looks` / `glyphs` / `edges` | comparison pictures |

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

Add subjects as small plugins next to a piece. See [docs/EXTENDING.md](docs/EXTENDING.md).

Fonts come from your system, so pieces differ slightly between macOS, Windows and Linux. Pass a font file in `glyphs.font`
for identical results.

## Support

If glyphgarden made something you like, [a star](https://github.com/M1ralai/glyphgarden) helps other people find it.

MIT licensed.
