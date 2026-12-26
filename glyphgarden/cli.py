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
    p = argparse.ArgumentParser(prog="glyphgarden", description="Botanical motion pieces set in type.")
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
    a = sub.add_parser("reference", help="all options, actors, looks and glyph sets, straight from the code")
    a.add_argument("--json", action="store_true")
    a = sub.add_parser("specimen", help="image comparing looks, glyph sets or edges on one flower")
    a.add_argument("what", choices=("looks", "glyphs", "edges"))
    a.add_argument("--out", default="specimen.png")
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
        return _reference(args.json)
    if args.cmd == "specimen":
        from .specimen import specimen
        print(specimen(args.what, args.out))
        return 0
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
        print(video(piece, args.out or _out(piece, name + ".mp4"), args.jobs, args.crf))
    return 0


def _reference(as_json):
    from .actors import ACTORS, describe
    from .fonts import ROLES
    from .glyphs import SETS
    from .looks import LOOKS
    from .piece import CAPTION, SECTIONS
    from .scene import MATERIALS
    opts = lambda spec: {k: dict(default=d, help=h) for k, (d, h) in spec.items()}
    ref = dict(sections={k: opts(v) for k, v in SECTIONS.items()}, caption=opts(CAPTION), actors={k: describe(v) for k, v in ACTORS.items()},
               looks={k: dict(note=v["note"], mode=v["mode"], ground=v["ground"], materials=v["materials"], light=v["light"], finish=v["finish"])
                      for k, v in LOOKS.items()}, glyph_sets=SETS, fonts=list(ROLES), materials=MATERIALS)
    if as_json:
        print(json.dumps(ref, indent=1, ensure_ascii=False))
        return 0
    for title, spec in [*((f"[{k}]", v) for k, v in ref["sections"].items()), ("[[caption]]", ref["caption"]),
                        *((f'[[actor]] type = "{k}"', v) for k, v in ref["actors"].items())]:
        print(f"\n{title}")
        for k, v in spec.items():
            print(f"  {k:<11} {json.dumps(v['default'], ensure_ascii=False):<20} {v['help']}" + (f" ({', '.join(v['choices'])})" if v.get("choices") else ""))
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
