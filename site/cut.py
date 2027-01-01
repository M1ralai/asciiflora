"""Cuts a TrueType font down to some of its characters. Their outlines, widths and hints for small sizes stay as they are, so nobody sees a difference.
What goes is everything about the other characters, and the rules for scripts that need some (GPOS, GSUB). fontTools would do it too; this needs nothing."""
import struct

KEPT = ("cvt ", "fpgm", "prep", "gasp")                               # the hints: Windows sets small letters with them


def _tables(data):
    out = {}
    for i in range(struct.unpack(">H", data[4:6])[0]):
        tag, _, at, size = struct.unpack(">4sIII", data[12 + 16 * i:28 + 16 * i])
        out[tag.decode()] = data[at:at + size]
    return out


def characters(data):
    """-> which characters a font has: code -> number of its shape"""
    c, out = _tables(data)["cmap"], {}
    for i in range(struct.unpack(">H", c[2:4])[0]):
        a = struct.unpack(">I", c[8 + 8 * i:12 + 8 * i])[0]
        kind = struct.unpack(">H", c[a:a + 2])[0]
        if kind == 12:
            for k in range(struct.unpack(">I", c[a + 12:a + 16])[0]):
                first, last, shape = struct.unpack(">III", c[a + 16 + 12 * k:a + 28 + 12 * k])
                out.update({x: shape + x - first for x in range(first, last + 1)})
        elif kind == 4:
            n = struct.unpack(">H", c[a + 6:a + 8])[0] // 2
            end, start, delta, away = (struct.unpack(f">{n}{t}", c[p:p + 2 * n]) for t, p in (("H", a + 14), ("H", a + 16 + 2 * n), ("h", a + 16 + 4 * n), ("H", a + 16 + 6 * n)))
            for k in range(n):
                for x in range(start[k], min(end[k], 0xFFFE) + 1):
                    shape = x
                    if away[k]:
                        p = a + 16 + 6 * n + 2 * k + away[k] + 2 * (x - start[k])
                        shape = struct.unpack(">H", c[p:p + 2])[0]
                        if not shape:
                            continue
                    out.setdefault(x, shape + delta[k] & 0xFFFF)
    return {x: shape for x, shape in out.items() if shape}


def ranges(codes, gap=1):
    """-> the same characters the way a style sheet wants them: U+20-7E, U+A0. gap: how far apart two may stand and still be written as one range"""
    runs = []
    for c in sorted(codes):
        if runs and c <= runs[-1][1] + gap:
            runs[-1][1] = c
        else:
            runs.append([c, c])
    return ", ".join(f"U+{a:X}" + (f"-{b:X}" if b > a else "") for a, b in runs)


def _parts(shape):
    """-> where in a shape the numbers of other shapes stand, and those numbers. é is an e and an accent"""
    out, p, more = [], 10, bool(shape) and struct.unpack(">h", shape[:2])[0] < 0
    while more:
        flags, other = struct.unpack(">HH", shape[p:p + 4])
        out.append((p + 2, other))
        p += 4 + (4 if flags & 1 else 2) + (2 if flags & 8 else 4 if flags & 64 else 8 if flags & 128 else 0)
        more = flags & 32
    return out


def cut(data, keep):
    """data: a font file. keep: which characters stay, as codes. -> a font file"""
    t, have = _tables(data), characters(data)
    have = {c: have[c] for c in sorted(keep) if c in have and c <= 0xFFFF}
    count, wide, long_ = struct.unpack(">H", t["maxp"][4:6])[0], struct.unpack(">H", t["hhea"][34:36])[0], struct.unpack(">h", t["head"][50:52])[0]
    at = struct.unpack(f">{count + 1}I", t["loca"][:4 * count + 4]) if long_ else [2 * x for x in struct.unpack(f">{count + 1}H", t["loca"][:2 * count + 2])]
    shape = lambda g: t["glyf"][at[g]:at[g + 1]]

    order, todo = [0], list(have.values())                            # the first shape is the box for what is missing
    while todo:
        g = todo.pop(0)
        if g not in order:
            order.append(g)
            todo += [other for _, other in _parts(shape(g))]
    number = {g: i for i, g in enumerate(order)}

    glyf, loca, hmtx = bytearray(), [0], bytearray()
    for g in order:
        b = bytearray(shape(g))
        for p, other in _parts(b):
            b[p:p + 2] = struct.pack(">H", number[other])
        glyf += b + b"\0" * (-len(b) % 4)
        loca.append(len(glyf))
        last = min(g, wide - 1)                                       # in a typewriter font the later shapes share one width
        hmtx += t["hmtx"][4 * last:4 * last + 2] + (t["hmtx"][4 * g + 2:4 * g + 4] if g < wide else t["hmtx"][4 * wide + 2 * (g - wide):][:2])
    short = len(glyf) < 1 << 17

    runs = []                                                         # characters in a row whose shapes stand in a row too
    for c, g in have.items():
        if runs and c == runs[-1][1] + 1 and number[g] - c == runs[-1][2]:
            runs[-1][1] = c
        else:
            runs.append([c, c, number[g] - c])
    runs.append([0xFFFF, 0xFFFF, 1])
    n, k = len(runs), 1 << len(runs).bit_length() - 1
    cmap = struct.pack(">HHHHIHHI", 0, 2, 0, 3, 20, 3, 1, 20) + struct.pack(">7H", 4, 16 + 8 * n, 0, 2 * n, 2 * k, k.bit_length() - 1, 2 * (n - k)) \
        + struct.pack(f">{n}H", *(r[1] for r in runs)) + b"\0\0" + struct.pack(f">{n}H", *(r[0] for r in runs)) + struct.pack(f">{n}H", *(r[2] & 0xFFFF for r in runs)) + b"\0\0" * n

    _, records, texts = struct.unpack(">HHH", t["name"][:6])          # its names and who made it. The whole licence lies next to the font
    name, words = bytearray(), bytearray()
    for i in range(records):
        *who, what, size, p = struct.unpack(">6H", t["name"][6 + 12 * i:18 + 12 * i])
        if who[0] == 3 and what in (0, 1, 2, 3, 4, 5, 6, 14):
            name += struct.pack(">6H", *who, what, size, len(words))
            words += t["name"][texts + p:texts + p + size]

    post = t["post"]                                                  # the names of the shapes. Macs without a fine screen set a font a shade differently when it has none
    if post[:4] == b"\0\2\0\0":
        p, listed = 34 + 2 * count, []
        while p < len(post):
            listed.append(post[p:p + 1 + post[p]])
            p += 1 + post[p]
        index, own = [struct.unpack(">H", post[34 + 2 * g:36 + 2 * g])[0] for g in order], []
        for i, k in enumerate(index):
            if k >= 258:                                              # the first 258 names are known to everybody
                index[i] = 258 + len(own)
                own.append(listed[k - 258])
        post = post[:32] + struct.pack(f">{len(order) + 1}H", len(order), *index) + b"".join(own)

    return _file({
        "OS/2": t["OS/2"][:64] + struct.pack(">HH", min(have), max(have)) + t["OS/2"][68:], "cmap": cmap, "glyf": bytes(glyf), "hmtx": bytes(hmtx),
        "head": t["head"][:8] + b"\0" * 4 + t["head"][12:50] + struct.pack(">h", not short) + t["head"][52:], "hhea": t["hhea"][:34] + struct.pack(">H", len(order)),
        "loca": struct.pack(f">{len(loca)}H", *(x // 2 for x in loca)) if short else struct.pack(f">{len(loca)}I", *loca), "maxp": t["maxp"][:4] + struct.pack(">H", len(order)) + t["maxp"][6:],
        "name": struct.pack(">HHH", 0, len(name) // 12, 6 + len(name)) + bytes(name + words), "post": post, **{k: t[k] for k in KEPT if k in t}})


def _sum(b):
    b += b"\0" * (-len(b) % 4)
    return sum(struct.unpack(f">{len(b) // 4}I", b)) & 0xFFFFFFFF


def _file(tables):
    n = len(tables)
    k = 1 << n.bit_length() - 1
    head, body, seal = struct.pack(">I4H", 0x10000, n, 16 * k, k.bit_length() - 1, 16 * (n - k)), b"", 0
    for tag in sorted(tables):
        b, at = tables[tag], 12 + 16 * n + len(body)
        head += tag.encode() + struct.pack(">III", _sum(b), at, len(b))
        body += b + b"\0" * (-len(b) % 4)
        seal = at + 8 if tag == "head" else seal
    out = bytearray(head + body)
    out[seal:seal + 4] = struct.pack(">I", 0xB1B0AFBA - _sum(bytes(out)) & 0xFFFFFFFF)
    return bytes(out)
