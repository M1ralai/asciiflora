"""Draws the flowers that can be copied as text, with the pen of the engine (asciiflora/pen.py): site/plain/<name>-<columns>.txt

    python site/plain.py              what is not there yet
    python site/plain.py rose lily    these again, in every size
    python site/plain.py rose-24      only this one

The files are what the pages show. Look at each of them after drawing. A stray character may be corrected by hand: only what you name is drawn over."""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "plain")
SIZES = (24, 40, 60)                                                 # columns: a message on a phone, a comment or a README, a wide window


def flower(species, **k):
    return dict(dict(type="flower", species=species, entrance="still", alive=False, stem_width=.8, at=[0, 2.2, 0], root=[.3, -4, 0], leaf_size=2), **k)


def butterfly(kind, **k):
    return dict(dict(type="butterfly", kind_of=kind, size=4.2, entrance="still", alive=False, rest=.05, head=[0, 1, 0], up=[0, 0, 1]), **k)


def tied(*flowers):
    return [flower(species, **dict(dict(tie=[0, -1.2, 0], root=[foot, -3.4, 0], leaves=0), **k)) for species, foot, k in flowers]


TULIPS = tied(("tulip", .5, dict(at=[-2, 2.2, 0], size=1.5, face=[-.25, .93, .3])), ("tulip", -.5, dict(at=[2, 2.2, 0], size=1.5, face=[.25, .93, .3])), ("tulip", 0, dict(at=[0, 3.2, .5], size=1.7, face=[0, .95, .3])))
# name -> what is drawn, how places without a line are filled, and how narrow a petal may be before it loses its border. 24: what is different where a flower is only 24 characters wide, it has fewer petals there
DRAWN = {
    "rose": (flower("rose", at=[0, 2.6, 0], size=2.5, face=[.05, .55, .85], root=[.2, -4, 0], leaf_size=2.3, leaf_at=[.3, .52]), "light", 1.15,
             {24: (flower("rose", at=[0, 2.4, 0], size=2.6, face=[0, .45, .9], root=[.2, -3, 0], leaf_size=2.4, seed=2, shape=dict(petals=14)), "light", 1.1)}),
    "tulip": (flower("tulip", at=[0, 2.4, 0], size=2.3, face=[0, .95, .3], root=[.2, -2.9, 0], leaf_size=2.5, leaf_at=[.25, .5]), "soft", 1,
              {24: (flower("tulip", size=2.3, face=[0, .95, .3], root=[.2, -2.5, 0], leaf_size=2.4, leaf_at=[.25, .52]), "none", 1.2)}),
    "daisy": (flower("daisy", at=[0, 2.4, 0], size=2.4, face=[0, .2, 1], leaf_size=1.8), "none", 1, {24: (flower("daisy", size=2.6, face=[0, .15, 1], root=[.3, -3.2, 0], shape=dict(petals=11, width=.24)), "none", 1)}),
    "sunflower": (flower("sunflower", size=2.7, face=[0, .12, 1], root=[.1, -4.2, 0], leaf_size=2.6, shape=dict(petals=21)), "none", 1,
                  {24: (flower("sunflower", at=[0, 2, 0], size=2.8, face=[0, .1, 1], root=[.1, -3.4, 0], leaf_size=2.6, shape=dict(petals=14)), "none", 1)}),
    "lily": (flower("lily", size=2.6, face=[.1, .4, .92], root=[.2, -4, 0], leaf_size=2.6), "light", 1, {24: (flower("lily", size=2.6, face=[.1, .4, .92], root=[.2, -3.2, 0], leaf_size=2.6, leaf_shape="lance"), "none", 1)}),
    "poppy": (flower("poppy", size=2.3, face=[0, .4, .9], root=[.5, -4, 0], leaf_size=2.2), "light", 1, {24: (flower("poppy", size=2.5, face=[0, .4, .9], root=[.5, -3.2, 0]), "none", 1.2)}),
    "cosmos": (flower("cosmos", size=2.4, face=[0, .25, 1]), "light", 1, {24: (flower("cosmos", size=2.6, face=[0, .2, 1], root=[.3, -3.2, 0]), "none", 1)}),
    "anemone": (flower("anemone", size=2.3, face=[0, .3, .95]), "light", 1, {24: (flower("anemone", size=2.5, face=[0, .2, 1], root=[.3, -3.2, 0], shape=dict(petals=7)), "none", 1)}),
    "bouquet": (TULIPS, "soft", 1, {24: (TULIPS, "none", 1)}),
    "butterfly": (butterfly("swallowtail"), "dark", 2.4, {24: (butterfly("swallowtail"), "none", 1)}),
    "monarch": (butterfly("monarch"), "wing", 2.4, {60: (butterfly("monarch"), "wing", 4)}),
    "luna-moth": (butterfly("luna moth", size=3.8), "none", 1, {}),
}


def draw(name, columns):
    """-> the flower as text, this many characters wide"""
    import bridge

    from asciiflora.pen import text
    if not getattr(bridge, "_ready", False):
        bridge.start(os.path.join(HERE, "fonts"), os.path.join(HERE, "..", "plugins"))
        bridge._ready = True
    what, shades, thin, other = DRAWN[name]
    what, shades, thin = other.get(columns, (what, shades, thin))
    state = dict(piece=dict(seconds=8, width=1080, height=1080, wind=0), camera=dict(zoom=[1, 1]), look=dict(name="graphite"), opening=dict(mode="none"), ending=dict(mode="cut"), glyphs=dict(cell=[4, 8]), actor=what if isinstance(what, list) else [what])
    return text(bridge.load(json.dumps(state), 2160), 5, columns, shades, thin)


def file(name, columns):
    return os.path.join(OUT, f"{name}-{columns}.txt")


if __name__ == "__main__":
    sys.path[:0] = [HERE, os.path.dirname(HERE)]
    os.makedirs(OUT, exist_ok=True)
    wanted = sys.argv[1:]
    for name in DRAWN:
        for columns in SIZES:
            if name in wanted or f"{name}-{columns}" in wanted or not wanted and not os.path.exists(file(name, columns)):
                with open(file(name, columns), "w", encoding="utf-8") as f:
                    f.write(draw(name, columns) + "\n")
                print(os.path.relpath(file(name, columns)), flush=True)
