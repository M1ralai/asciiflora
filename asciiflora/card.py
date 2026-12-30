"""Video frames drawn by the graphics card.

The card is reached through a browser that nobody sees: Chrome, Chromium, Edge or Brave, whichever is installed. It runs the engine that
site/js/compile.py makes from these Python files, the same one the website uses, with this computer's fonts and the piece's own plugins.
Pictures come back over a connection inside this computer. Whatever is missing or goes wrong raises NoCard, and render.py draws on with the processor.
"""
from __future__ import annotations

import json
import os
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import tomllib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np

from . import fonts
from .mathx import f32

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LIMIT = 8.0                                                            # see far(): the examples are at 1 to 3, a card that draws nothing at 30 and more
AHEAD = 12                                                             # pictures drawn before the video has taken them
PAGE = """<!doctype html><script>
const say = m => fetch('broken', { method: 'POST', body: String(m) });
for (let i = 0; i < 2; i++) { const w = new Worker('film.js', { type: 'module' }); w.onerror = e => say(e.message || 'the engine did not start'); }
</script>"""


class NoCard(Exception):
    pass


def browser():
    """A browser of the Chrome family, or None. ASCIIFLORA_BROWSER names one; empty = none."""
    own = os.environ.get("ASCIIFLORA_BROWSER")
    if own is not None:
        return shutil.which(own) if own else None
    for name in ("Google Chrome", "Chromium", "Microsoft Edge", "Brave Browser"):
        for top in ("/Applications", os.path.expanduser("~/Applications")):
            path = f"{top}/{name}.app/Contents/MacOS/{name}"
            if os.path.exists(path):
                return path
    for top in filter(None, map(os.environ.get, ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA"))):
        for tail in ("Google/Chrome/Application/chrome.exe", "Microsoft/Edge/Application/msedge.exe", "BraveSoftware/Brave-Browser/Application/brave.exe"):
            if os.path.exists(os.path.join(top, tail)):
                return os.path.join(top, tail)
    return next(filter(None, map(shutil.which, ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "brave-browser"))), None)


def i420(frame):
    """RGB picture -> the bytes video is made of: brightness, then two colour planes at half size (bt709). The twin of `yuv` in site/js/card.js."""
    x = f32(frame)
    y = x @ f32([.18259, .61423, .06201]) + 16.5
    h, w = x.shape[0] // 2, x.shape[1] // 2
    c = x[:2 * h, :2 * w].reshape(h, 2, w, 2, 3).mean((1, 3))
    return b"".join(p.astype(np.uint8).tobytes() for p in (y, c @ f32([-.10064, -.33857, .43922]) + 128.5, c @ f32([.43922, -.39894, -.04027]) + 128.5))


def formed(piece):
    """A moment when everything has arrived and nothing has begun to leave. The first picture is often empty, and two empty ones always agree."""
    end = piece.seconds - (0 if piece.ending["mode"] == "none" else piece.ending["seconds"]) - .2
    start = [a.arrival[1] for a in piece.actors if getattr(a, "arrival", None)] + [piece.opening["span"][1] if piece.opening["mode"] == "develop" else 0]
    return max(0.0, min(end, max(start) + .3))


def far(piece, frame, ink, data, k=12):
    """How much the card's picture differs where this engine has put ink, 0..255, or None when there is too little to see. Patches of k x k pixels are
    compared, not pixels: where two characters fit equally well (8 and B) the two engines may choose differently, and that is no mistake."""
    h, w = frame.shape[0] // k, frame.shape[1] // k
    patches = lambda a: a[:h * k, :w * k].reshape(h, k, w, k).mean((1, 3))
    on = patches(ink) > .03
    if on.mean() < .002:
        return None
    mine, card = (patches(np.frombuffer(d, np.uint8, frame.shape[0] * frame.shape[1]).reshape(frame.shape[:2]).astype(np.float32)) for d in (i420(frame), data))
    return float(np.abs(mine - card)[on].mean())


class Studio:
    """with Studio(piece) as s: for data in s.frames(times): ..."""

    def __init__(self, piece, wait=90):
        self.piece, self.wait = piece, wait
        self.lock = threading.Condition()
        self.done, self.next, self.taken, self.broken, self.times = {}, 0, 0, None, []
        self.server = self.browser = self.folder = None

    # ---------- what the page asks for ----------
    def _job(self):
        """Everything a drawing needs, in plain data."""
        piece, faces, roles = self.piece, {}, {}
        with open(piece.path, "rb") as f:
            raw = tomllib.load(f)
        used = [raw.get("glyphs", {}).get("font"), raw.get("scroll", {}).get("font"), *(c.get("font") for c in raw.get("caption", []))]
        for role in {*fonts.ROLES, *filter(None, used)}:
            path, index = next(((p, i) for p, i in fonts.ROLES.get(role, [(role, 0)]) if os.path.exists(p)), (None, 0))
            if path is None or path.lower().endswith(".otf"):
                raise NoCard(f"the font {role!r} cannot be read by the browser engine")
            name = roles[role] = f"{len(faces)}"
            faces[name] = [f"font{len(faces)}", index]
            self.files[faces[name][0]] = path
        shared, plugins, own = os.path.join(ROOT, "plugins"), [], []
        for p in piece.piece["plugins"]:
            path = os.path.abspath(piece._find(p))
            if os.path.dirname(path) == shared:
                plugins.append("c_" + os.path.basename(path)[:-3] + ".js")
            else:
                own.append(path)
                plugins.append(f"own_{len(own) - 1}.js")
        text = {piece.scroll["text"]: "\n".join(piece.behind.lines)} if piece.behind else {}
        return dict(piece=raw, faces=faces, roles=roles, plugins=plugins, sources=text), own

    def _get(self, name):
        if name == "":
            return PAGE.encode(), "text/html"
        if name == "job":
            return self.job, "application/json"
        if name == "next":
            with self.lock:
                self.lock.wait_for(lambda: self.broken or self.next >= len(self.times) or self.next < self.taken + AHEAD)
                if self.broken or self.next >= len(self.times):
                    return b"null", "application/json"
                self.next += 1
                return json.dumps([self.next - 1, self.times[self.next - 1]]).encode(), "application/json"
        path = self.files.get(name) or (os.path.join(self.folder, "engine", name) if name in self.engine else None)
        if path is None:
            return None
        with open(path, "rb") as f:
            return f.read(), "text/javascript" if name.endswith(".js") else "application/octet-stream"

    def _post(self, name, body):
        with self.lock:
            if name == "broken":
                self.broken = self.broken or body.decode(errors="replace")[:300]
            elif name.isdigit():
                self.done[int(name)] = body
            self.lock.notify_all()

    def __enter__(self):
        try:
            self._open()
        except BaseException as e:
            self.__exit__()
            if isinstance(e, (NoCard, KeyboardInterrupt)):
                raise
            raise NoCard(str(e)) from e
        return self

    def _open(self):
        path, compiler = browser(), os.path.join(ROOT, "site", "js", "compile.py")
        if not path:
            raise NoCard("no Chrome, Chromium, Edge or Brave found")
        if not os.path.exists(compiler):
            raise NoCard("the site folder with the browser engine is missing")
        if self.piece.W % 4 or self.piece.H % 2:
            raise NoCard("the width must be a multiple of 4 and the height of 2")
        self.folder = tempfile.mkdtemp(prefix="asciiflora-")
        self.files = {"film.js": os.path.join(ROOT, "site", "js", "film.js")}
        job, own = self._job()
        engine = os.path.join(self.folder, "engine")
        r = subprocess.run([sys.executable, compiler, engine, *own], capture_output=True, text=True, stdin=subprocess.DEVNULL)
        if r.returncode:                                                # a plugin may use Python that the compiler does not know
            raise NoCard((r.stderr.strip().splitlines() or ["the engine could not be compiled"])[-1])
        self.job, self.engine = json.dumps(job).encode(), set(os.listdir(engine))
        secret, studio = "/" + secrets.token_urlsafe(16) + "/", self

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, *a):
                pass

            def answer(self, code, body=b"", kind="text/plain"):
                self.send_response(code)
                self.send_header("Content-Type", kind)
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def do_GET(self):
                found = studio._get(self.path[len(secret):]) if self.path.startswith(secret) else None
                self.answer(200, *found) if found else self.answer(404)

            def do_POST(self):
                body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
                if not self.path.startswith(secret):
                    return self.answer(404)
                studio._post(self.path[len(secret):], body)
                self.answer(200)

        class Server(ThreadingHTTPServer):
            daemon_threads = True

            def handle_error(self, *a):                                 # the browser has gone: _wait notices
                pass

        self.server = Server(("127.0.0.1", 0), Handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.browser = subprocess.Popen([path, "--headless=new", f"--user-data-dir={self.folder}/profile", "--no-first-run", "--no-default-browser-check", "--disable-extensions",
                                         "--disable-background-networking", "--disable-sync", "--mute-audio", "--disable-background-timer-throttling", "--disable-renderer-backgrounding",
                                         "--ignore-gpu-blocklist", f"http://127.0.0.1:{self.server.server_address[1]}{secret}"],
                                        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    def __exit__(self, *_):
        with self.lock:
            self.broken = self.broken or "closed"
            self.lock.notify_all()
        if self.browser:
            self.browser.terminate()
            try:
                self.browser.wait(5)
            except subprocess.TimeoutExpired:
                self.browser.kill()
        if self.server:
            self.server.shutdown()
            self.server.server_close()
        if self.folder:
            shutil.rmtree(self.folder, ignore_errors=True)

    def _wait(self, k):
        left = self.wait
        with self.lock:
            while k not in self.done:
                if self.broken:
                    raise NoCard(self.broken)
                if left <= 0:
                    raise NoCard("the browser does not answer")
                if self.browser.poll() is not None:
                    raise NoCard("the browser closed")
                left -= not self.lock.wait(1)
            data = self.done.pop(k)
        if len(data) != self.piece.W * self.piece.H * 3 // 2:
            raise NoCard("a picture arrived incomplete")
        return data

    def frames(self, times):
        """The pictures in order, as I420. The first thing the card draws is compared with what this engine draws."""
        with self.lock:
            self.times = [self.at, *times]
            self.lock.notify_all()
        stats = {}
        mine = self.piece.frame(self.at, stats)
        self.off = far(self.piece, mine, stats["ink"], self._wait(0))
        if self.off is None or self.off > LIMIT:
            raise NoCard("there is too little to compare" if self.off is None else f"it draws something else ({self.off:.1f} of 255)")
        for k in range(1, len(times) + 1):
            data = self._wait(k)
            with self.lock:
                self.taken = k
                self.lock.notify_all()
            yield data

    @property
    def at(self):
        return formed(self.piece)

