"""Command line. Every command prints plain text or JSON that an agent can read."""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys

from . import __version__


def _out(piece, name):
    folder = os.path.join(piece.folder, "out")
    os.makedirs(folder, exist_ok=True)
    return os.path.join(folder, name)


def main(argv=None):
    p = argparse.ArgumentParser(prog="asciiflora", description="Botanical motion pieces set in type.")
    p.add_argument("--version", action="version", version=__version__)
    sub = p.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("new", help="create a piece folder with a brief to fill in")
    a.add_argument("folder")
    a.add_argument("--lang", choices=("en", "tr"), default="en")
    for name, text in (("check", "validate piece.toml without drawing"), ("still", "one full-size frame"), ("sheet", "contact sheet over time"),
                       ("review", "measurements and notes as JSON"), ("render", "write the video")):
        a = sub.add_parser(name, help=text)
        a.add_argument("piece")
        if name == "still":
            a.add_argument("--at", type=float, help="seconds (default: 60%% of the piece)")
        if name == "sheet":
            a.add_argument("--at", type=float, nargs="+", help="seconds (default: 8 even steps)")
        if name == "render":
            a.add_argument("--out")
            a.add_argument("--jobs", type=int)
            a.add_argument("--crf", type=int, default=18, help="lower = better and larger")
            a.add_argument("--no-card", action="store_true", help="use only the processor: no browser for drawing, libx264 for writing the video")
    a = sub.add_parser("reference", help="all options, actors, looks and glyph sets, straight from the code")
    a.add_argument("--json", action="store_true")
    a.add_argument("only", nargs="?", help="just this actor, section or species, e.g. flower")
    a = sub.add_parser("specimen", help="image comparing looks, glyph sets, edges or species")
    a.add_argument("what", choices=("looks", "glyphs", "edges", "species"))
    a.add_argument("--out", default="specimen.png")
    a = sub.add_parser("plugin", help="new = start a plugin file, test = check it and draw a preview")
    a.add_argument("what", choices=("new", "test"))
    a.add_argument("file")
    a.add_argument("--out", help="where test writes its picture")
    args = p.parse_args(argv)
    try:
        return _run(args)
    except (ValueError, RuntimeError, OSError) as e:
        print(f"error: {e}", file=sys.stderr)
        return 1


def _run(args):
    from .piece import Piece
    if args.cmd == "new":
        src = os.path.join(os.path.dirname(__file__), "templates")
        os.makedirs(args.folder, exist_ok=False)
        shutil.copy(os.path.join(src, f"brief.{args.lang}.md"), os.path.join(args.folder, "brief.md"))
        shutil.copy(os.path.join(src, "piece.toml"), os.path.join(args.folder, "piece.toml"))
        print(f"Created {args.folder}/brief.md (for the person) and {args.folder}/piece.toml (for the agent).")
        return 0
    if args.cmd == "reference":
        return _reference(args.json, args.only)
    if args.cmd == "specimen":
        from .specimen import specimen
        print(specimen(args.what, args.out))
        return 0
    if args.cmd == "plugin":
        from . import workshop
        if args.what == "new":
            print(f"Created {workshop.create(args.file)}. Edit it, then: plugin test {args.file}")
            return 0
        text, good = workshop.test(args.file, args.out)
        print(text)
        return 0 if good else 1
    piece = Piece(args.piece)
    if args.cmd == "check":
        print(f"ok: {piece.piece['title']}, {piece.seconds:g} s, {len(piece.actors)} actors")
    elif args.cmd == "still":
        from PIL import Image
        t = piece.seconds * .6 if args.at is None else args.at
        out = _out(piece, f"still_{t:05.2f}.png")
        Image.fromarray(piece.frame(t)).save(out)
        print(out)
    elif args.cmd == "sheet":
        from .render import sheet
        times = args.at or [piece.seconds * (i + .5) / 8 for i in range(8)]
        print(sheet(piece.path, times, _out(piece, "sheet.png")))
    elif args.cmd == "review":
        from .review import review
        print(json.dumps(review(piece), indent=2, ensure_ascii=False))
    elif args.cmd == "render":
        from .render import video
        name = os.path.basename(piece.folder) or "piece"
        print(video(piece, args.out or _out(piece, name + ".mp4"), args.jobs, args.crf, card=not args.no_card))
    return 0


def _reference(as_json, only=None):
    import glob
    from .piece import load_plugin
    for path in sorted(glob.glob(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "plugins", "*.py"))):      # the shared ones
        load_plugin(path)
    from .actors import ACTORS, COLLECTIONS, REPEAT, describe
    from . import timeline
    from .actors.base import MOTION
    from .actors.flora import SHAPE, SPECIES
    from .fonts import ROLES
    from .glyphs import SETS
    from .looks import LOOKS
    from .piece import CAPTION, SECTIONS
    from .scene import MATERIALS
    opts = lambda spec: {k: dict(default=d, help=h) for k, (d, h) in spec.items()}
    ref = dict(sections={k: opts(v) for k, v in SECTIONS.items()}, caption=opts(CAPTION), actors={k: describe(v) for k, v in ACTORS.items()},
               every_actor=opts(REPEAT), shape={k: dict(default=d, help=h, low=lo, high=hi) for k, (d, h, lo, hi) in SHAPE.items()}, species=SPECIES,
               looks={k: dict(note=v["note"], mode=v["mode"], ground=v["ground"], text=v["text"], materials=v["materials"], light=v["light"], finish=v["finish"])
                      for k, v in LOOKS.items()}, glyph_sets=SETS, fonts=list(ROLES), materials=MATERIALS)
    if only:
        if only in SPECIES:
            print(f'[actor.shape] as in species "{only}". A pair is [heart, rim]')
            for k, v in SPECIES[only].items():
                print(f"  {k:<14} {json.dumps(v):<16} {SHAPE[k][1]}")
            return 0
        if only in COLLECTIONS:
            inline = lambda v: "{ " + ", ".join(f"{k} = {inline(x)}" for k, x in v.items()) + " }" if isinstance(v, dict) else "[" + ", ".join(map(inline, v)) + "]" if isinstance(v, list) else json.dumps(v, ensure_ascii=False)
            print(f"{COLLECTIONS[only]['title']}: {COLLECTIONS[only]['note']}. Write each as [[actor]], or behind into =")
            for label, table in COLLECTIONS[only]["things"].items():
                print(f"  {label:<26} {inline(table)}")
            if only not in ACTORS:
                return 0
        if only in ACTORS:
            ref["actors"], ref["sections"] = {only: ref["actors"][only]}, {}
        elif only in SECTIONS:
            ref["sections"], ref["actors"] = {only: ref["sections"][only]}, {}
        else:
            raise ValueError(f"{only!r} is not an actor, collection, section or species: {', '.join((*ACTORS, *COLLECTIONS, *SECTIONS, *SPECIES))}")
    if as_json:
        print(json.dumps(ref, indent=1, ensure_ascii=False))
        return 0
    for title, spec in [*((f"[{k}]", v) for k, v in ref["sections"].items()), *([] if only else [("[[caption]]", ref["caption"])]),
                        *((f'[[actor]] type = "{k}"', v) for k, v in ref["actors"].items())]:
        print(f"\n{title}")
        for k, v in spec.items():
            print(f"  {k:<11} {json.dumps(v['default'], ensure_ascii=False):<20} {v['help']}" + (f" ({', '.join(v['choices'])})" if v.get("choices") else ""))
        if "shape" in spec:
            print("  [actor.shape]  A pair is [heart, rim]; one number sets both. Values of a species: reference <species>")
            for k, v in ref["shape"].items():
                print(f"    {k:<14} {'' if v['low'] is None else str(v['low']) + '..' + str(v['high']):<9} {v['help']}")
    if ref["actors"]:
        print("\nEvery [[actor]]: [actor.motion]")
        for k, (d, h, lo, hi) in MOTION.items():
            print(f"  {k:<11} {f'{lo}..{hi}':<20} {h}")
        print("\nEvery [[actor]]: [[actor.then]], plus any parameter above with its new value")
        for k, h in timeline.OWN.items():
            print(f"  {k:<11} {h}")
        print("\nEvery [[actor]] also takes")
        for k, v in ref["every_actor"].items():
            print(f"  {k:<11} {json.dumps(v['default']):<20} {v['help']}")
    if only:
        return 0
    print("\nSpecies:", ", ".join(SPECIES), "\n  Your own: [species.name] with based_on = \"cosmos\" and any key of [actor.shape]")
    print("\nLooks")
    for k, v in ref["looks"].items():
        print(f"  {k:<11} {v['note']}")
    print("\nLook overrides: ground, text, mode, materials.<name> = [hex, ...], light.<key>, finish.<key>")
    print("  light:", ", ".join(LOOKS["nocturne"]["light"]), "\n  finish:", ", ".join(LOOKS["nocturne"]["finish"]))
    print("\nGlyph sets (or type any characters, or 'text:your words ')")
    for k, v in SETS.items():
        print(f"  {k:<11} {v}")
    print("\nMaterials:", ", ".join(MATERIALS))
    return 0
