"""Runs only the tests whose files have changed since they last passed.

    python tests/run.py               what is needed now
    python tests/run.py --list        what would run, and why
    python tests/run.py menu mcp      only these, still skipped when nothing has changed
    python tests/run.py --all         everything, whatever happened before

Every group names the files it depends on. When it passes, their fingerprint goes into tests/.passed.json (not in git). A new test belongs in
a group here; if a group reads a new file, add the file, or a change to it goes unnoticed.
"""
import glob
import hashlib
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KEPT = os.path.join(ROOT, "tests", ".passed.json")
ENGINE = ["asciiflora/**/*.py", "plugins/*.py"]
DRAWN = [*ENGINE, "examples/*/piece.toml", "site/bridge.py", "site/fonts/*"]
unit = lambda name: [sys.executable, "-m", "unittest", f"tests.test_{name}"]
GROUPS = {                                                    # name: (command, the files it depends on), quick ones first
    "menu": (unit("menu"), ["tests/test_menu.py", "site/build.py", "site/*.html", "site/pieces/*.json", "site/plain/*", "site/src/clips/*", "site/src/**/*.html", "site/src/_redirects", "site/src/assets/*-tr.js", "examples/*/piece.toml"]),
    "turkish": (unit("turkish"), ["tests/test_turkish.py", "site/build.py", "site/*.html", "site/js/core.js", "site/src/assets/*.js", "site/src/**/*.html", "site/api/app.js", *DRAWN]),
    "fetch": (unit("fetch"), ["tests/test_fetch.py", "site/build.py", "site/cut.py", "site/*.html", "site/js/*.js", "site/js/*.py", "site/pieces/*.json", "site/plain/*", "site/src/_headers", "site/src/assets/*", "site/src/**/*.html", *DRAWN]),
    "pen": (unit("pen"), ["tests/test_pen.py", "site/plain.py", "site/plain/*", "site/build.py", *DRAWN]),
    "gift": (unit("gift"), ["tests/test_gift.py", *DRAWN]),
    "palettes": (unit("palettes"), ["tests/test_palettes.py", "site/src/assets/palettes.js", *DRAWN]),
    "mcp": (unit("mcp"), ["tests/test_mcp.py", "site/mcp/*", "site/pieces/*.json", "site/src/assets/share.js", "site/src/assets/palettes.js", "site/src/assets/gift.js", "site/src/assets/editor.js", *DRAWN]),
    "site": (unit("site"), ["tests/test_site.py", *DRAWN]),
    "engine": (unit("asciiflora"), ["tests/test_asciiflora.py", "llms.txt", *DRAWN]),
    "card": (unit("card"), ["tests/test_card.py", "site/js/*.js", "site/js/*.py", *DRAWN]),
    "compiled": ([sys.executable, "site/js/bench.py"], ["site/js/*.js", "site/js/*.mjs", "site/js/*.py", "site/pieces/*.json", *DRAWN]),
    "browser": (["node", "tests/browser.mjs"], ["tests/browser.mjs", "site/js/*.js", "site/js/compile.py", "site/js/kernels.py", "site/build.py", "site/cut.py", "site/src/assets/*.js", "site/src/assets/app.css", "site/*.html", "site/src/**/*.html", "site/src/_redirects", "site/src/clips/poppy.mp4", "site/pieces/*.json", *DRAWN]),
}


def fingerprint(patterns):
    h = hashlib.sha256()
    for path in sorted({p for x in patterns for p in glob.glob(os.path.join(ROOT, x), recursive=True) if os.path.isfile(p)}):
        with open(path, "rb") as f:
            h.update(os.path.relpath(path, ROOT).encode() + b"\0" + hashlib.sha256(f.read()).digest())
    return h.hexdigest()


def main(args):
    names = [a for a in args if not a.startswith("--")] or list(GROUPS)
    unknown = [n for n in names if n not in GROUPS]
    if unknown:
        sys.exit(f"no such group: {', '.join(unknown)}. There are {', '.join(GROUPS)}")
    passed, failed = {}, []
    if os.path.exists(KEPT):
        with open(KEPT) as f:
            passed = json.load(f)
    for name in names:
        command, files = GROUPS[name]
        now = fingerprint(files)
        if passed.get(name) == now and "--all" not in args:
            print(f"unchanged  {name}", flush=True)
            continue
        if "--list" in args:
            print(f"to do      {name}  {'files changed' if name in passed else 'has not passed yet'}")
            continue
        r = subprocess.run(command, cwd=ROOT, capture_output=True, text=True)
        good = not r.returncode
        print(f"{'passed   ' if good else 'FAILED   '}  {name}" + ("" if good else "\n" + (r.stdout + r.stderr)[-4000:]), flush=True)
        passed.pop(name, None)
        if good:
            passed[name] = now
        else:
            failed.append(name)
        with open(KEPT, "w") as f:
            json.dump(passed, f, indent=1)
    return bool(failed)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
