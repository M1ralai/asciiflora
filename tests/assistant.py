"""Lets a real assistant use the MCP server of this folder and draws what comes out. Nothing here belongs to `tests/run.py`: it uses up the plan of
whoever is signed in to Claude Code, and whether a picture is good has to be looked at.

    python tests/assistant.py                     all requests with Sonnet, results in out/assistant/
    python tests/assistant.py white bouquet       only these
    python tests/assistant.py --model haiku       another model

The assistant has the three tools and nothing else: no files, no web, no instructions of this project.
"""
import concurrent.futures
import json
import os
import re
import subprocess
import sys
import tempfile
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "out", "assistant")
PORT = 8798
ASKED = {
    "white": "Make me an ASCII animation of an off-white flower on a white background.",
    "bouquet": "A birthday bouquet for my mum, please. Different flowers, cheerful.",
    "heart": "I want a rose for Mia, with the caption “for you ♥”.",
    "turkish": "Kız arkadaşım İpek'in doğum günü için güzel bir şey yapar mısın? Papatyaları çok sever, adı da geçsin.",
    "farewell": "Our cat Pablo died last week. Could you make something quiet for my sister?",
    "two": "An animation of two tulips that lean towards each other, for our anniversary. We met on 3 May 2019.",
    "story": "A rose opens, turns into a blue butterfly, and the butterfly flies away. Then the words: open the window.",
    "russian": "Сделай анимацию с цветком для моей бабушки, с подписью «спасибо, бабушка».",
    "card": "Make a card about me and my best friend Deniz. We have known each other for 12 years, he is always late, I always win at cards.",
    "gift": "Make a present for my friend Mia: daisies, in an envelope with her name on it. The note: open it before your coffee gets cold. From Leo.",
    "zarf": "Annem Ayşe'ye anneler günü hediyesi olarak bir lale gönderecegim, zarfın içinde olsun. Notu: iyi ki varsın, pazar günü geliyorum. Oğlun Can.",
    "palette": "Three different flowers in a soft pink and green palette, on a pale ground. Square, for a website.",
    "sadder": "Here is my piece, make it sadder: {link}",
}
SERVER = """import http from 'node:http'; import { answer } from './server.js';
http.createServer(async (q, r) => {
  const parts = []; for await (const c of q) parts.push(c);
  const a = await answer(new Request('http://127.0.0.1:%d' + q.url, { method: q.method, headers: q.headers, ...(['GET', 'HEAD'].includes(q.method) ? {} : { body: Buffer.concat(parts) }) }), async () => null);
  r.writeHead(a.status, Object.fromEntries(a.headers)); r.end(Buffer.from(await a.arrayBuffer()));
}).listen(%d, '127.0.0.1');""" % (PORT, PORT)
UNPACK = "import { unpack } from './site/src/assets/share.js'; console.log(JSON.stringify(await unpack(process.argv[1])));"
SYSTEM = "You are a helpful assistant in a chat app. The person cannot answer questions now, so decide yourself. Answer in their language."


def node(code, *args, cwd=ROOT):
    return subprocess.run(["node", "--no-warnings", "--input-type=module", "-e", code, *args], capture_output=True, text=True, cwd=cwd, check=True).stdout


def ask(name, text, model):
    servers = json.dumps({"mcpServers": {"asciiflora": {"type": "http", "url": f"http://127.0.0.1:{PORT}/mcp"}}})
    with tempfile.TemporaryDirectory() as empty:
        r = subprocess.run(["claude", "-p", text, "--model", model, "--system-prompt", SYSTEM, "--mcp-config", servers, "--strict-mcp-config", "--restricted", "--tools", "",
                            "--allowedTools", "mcp__asciiflora", "--disable-slash-commands", "--no-session-persistence", "--output-format", "stream-json", "--verbose"],
                           capture_output=True, text=True, cwd=empty, timeout=900, stdin=subprocess.DEVNULL)
    calls, answers, last, tools = [], [], "", []
    for line in r.stdout.splitlines():
        try:
            m = json.loads(line)
        except ValueError:
            continue
        if m.get("type") == "system" and m.get("subtype") == "init":
            tools = m.get("tools", [])
        for part in (m.get("message") or {}).get("content") or [] if m.get("type") in ("assistant", "user") else []:
            if isinstance(part, dict) and part.get("type") == "tool_use":
                calls.append([part["name"].split("__")[-1], part["input"]])
            if isinstance(part, dict) and part.get("type") == "tool_result":
                answers.append([bool(part.get("is_error")), part["content"] if isinstance(part["content"], str) else "\n".join(x.get("text", "") for x in part["content"])])
        if m.get("type") == "result":
            last = m.get("result") or ""
    return dict(name=name, asked=text, tools=tools, calls=calls, answers=answers, said=last, error=r.stderr[-800:] if not last else "")


def draw(piece, path):
    import bridge
    from PIL import Image
    f, seconds = bridge.load(json.dumps(piece), 540), piece.get("piece", {}).get("seconds", 10)
    shots = [Image.fromarray(f.frame(seconds * k)) for k in (.15, .35, .55, .72, .86)]
    sheet = Image.new("RGB", (sum(s.width for s in shots), shots[0].height))
    for i, s in enumerate(shots):
        sheet.paste(s, (i * s.width, 0))
    sheet.resize((sheet.width // 2, sheet.height // 2)).save(path)


def main(args):
    model = args.pop(args.index("--model") + 1) if "--model" in args else "sonnet"
    names = [a for a in args if a != "--model"] or list(ASKED)
    sys.path[:0] = [ROOT, os.path.join(ROOT, "site")]
    import bridge
    bridge.start(os.path.join(ROOT, "site", "fonts"), os.path.join(ROOT, "plugins"))
    os.makedirs(OUT, exist_ok=True)
    start = {"piece": {"title": "Sunday", "seconds": 12}, "look": {"name": "celadon"}, "actor": [{"type": "flower", "species": "lily", "at": [.5, 1.5, 0], "size": 3, "enter": [0, 4]}]}
    link = "https://asciiflora.com/v/#" + node("import { pack } from './site/src/assets/share.js'; console.log(await pack(JSON.parse(process.argv[1])));", json.dumps(start)).strip()
    server = subprocess.Popen(["node", "--no-warnings", "--input-type=module", "-e", SERVER], cwd=os.path.join(ROOT, "site", "mcp"))
    try:
        time.sleep(1)
        with concurrent.futures.ThreadPoolExecutor(3) as pool:
            for r in pool.map(lambda n: ask(n, ASKED[n].replace("{link}", link), model), names):
                with open(os.path.join(OUT, r["name"] + ".json"), "w", encoding="utf-8") as f:
                    json.dump(r, f, ensure_ascii=False, indent=1)
                links = re.findall(r"#([12][\w-]{20,})", r["said"])
                made = [re.search(r"#([12][\w-]{20,})", a) for (_, a), (c, _) in zip(r["answers"], r["calls"]) if c == "make_piece"]
                known = {m[1] for m in made if m}
                tries = sum(c == "make_piece" for c, _ in r["calls"])
                state, piece = "no link", None
                if links:
                    try:
                        piece, state = json.loads(node(UNPACK, links[-1])), "ok" if links[-1] in known else "mended"
                        if state == "mended" and json.dumps(piece) not in [json.dumps(json.loads(node(UNPACK, k))) for k in known]:
                            state = "WRONG PIECE"
                    except subprocess.CalledProcessError:
                        state = "BROKEN LINK"
                print(f"{r['name']:9} {state:11} make_piece {tries}x, refused {sum(e for (e, _), (c, _) in zip(r['answers'], r['calls']) if c == 'make_piece')}x, guide {sum(c == 'read_guide' for c, _ in r['calls'])}x {r['error']}", flush=True)
                if piece:
                    draw(piece, os.path.join(OUT, r["name"] + ".png"))
    finally:
        server.terminate()


if __name__ == "__main__":
    main(sys.argv[1:])
