# Taste

Animated character art turns cheap quickly. These are the decisions that keep it from doing so.

## Signs of a cheap piece, and what to do instead

| Cheap | Instead |
| --- | --- |
| Everything glows | One light source. Let half of the subject fall into shadow |
| Pure black, pure red, pure white | Tinted grounds, dusty mid-tones, bone or paper as the lightest value |
| Subject centred, whole and medium-sized | Off-centre, leaning, or so close that it leaves the frame |
| Hearts, sparkles, swarms, bows | One real thing observed closely. A moth says more than fifty butterflies |
| Terminal-style caption with a cursor | A short line in a serif italic, small, near an edge, or no caption |
| "I love you" in the caption | Say it sideways: a date, a place, half a sentence. Hide the direct words in the petals |
| Everything moves all the time | Slow entrance, long stillness, one late event |
| Solid cells behind the characters | No fills. Use `edge = "type"`, so the characters themselves are the shape |
| Type that jumps between tiny and huge | One size, moving a few percent (`variation`). Tone comes from colour |

## Composition

- Decide the subject. Everything else is there to give it scale or silence. One to three actors is normal.
- Leave 50 to 75% of the frame as quiet ground, or crop hard into a close-up. Avoid the middle.
- Turn flowers (`face`) away from the camera by 30 to 50 degrees. Faces seen head-on look like icons.
- Give stems a reason to bend, and let them leave the frame at the bottom.
- With two flowers, make one clearly larger, higher and earlier.
- With three or more, place them at different heights in an uneven triangle, never in a row. Let one lead.
- In a bouquet, put the fullest flower low and in front (`z` above 0), light ones high and behind.

## Light and colour

- Pick the look from the *hour and material* of the brief: candle (`oxblood`), moon (`nocturne`), paper in daylight
  (`herbarium`), sun print (`cyanotype`), glasshouse (`celadon`), print shop (`risograph`), pencil (`graphite`).
- Override a colour only to move closer to the brief. One family plus one accent (`petal_alt`).
- More drama: raise `light.shadow`, lower `light.ambient`, move `light.key` to the side.

## Characters

- Choose them for meaning first. A letter's own words, a birthday in numerals, a coder's symbols, stitches for a knitter.
- `structure` near 1 with `engraving` or `strokes` reads as drawing. Near 0.5 with `letters` reads as texture.
- For readable words use `text:...`, a cell of at least `[6, 10]` and a flower with few, broad petals and a clear
  silhouette (tulip, cosmos). Dense roses need small cells and a character set instead of text.
- With `edge = "type"` the silhouette does most of the work. Turn the flower until its outline alone is recognisable.
- Fine detail such as ferns, wings and stamens needs `cell = [4, 8]`. The `dots` set is a halftone: its marks differ in size by nature.
- Give materials different voices: petals speak, stems are strokes.

## Time

- 9 to 12 seconds: about half arriving, a third still, the rest leaving.
- Stagger entrances by at least a second. The caption comes after the subject has settled and stays for 2 seconds or more.
- `cadence` 12 to 15 feels drawn by hand. 30 feels like software.

- Movement: one or two entries of `[actor.motion]`, small. If everything sways alike, nothing is alive.
- Events: something should happen after the last flower is open. One `[[actor.then]]` is a surprise, eight are noise.

## Before you show it

Would it still be good as a single printed page? Can you name the light source? Is there anything you could remove?
