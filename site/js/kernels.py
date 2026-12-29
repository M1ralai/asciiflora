"""Writes the elementwise loops of nd.js: one plain loop per operation is what JavaScript runs fastest."""
MOD = "((x % y) + y) % y"
TWO = dict(add="x + y", sub="x - y", mul="x * y", div="x / y", floordiv="Math.floor(x / y)", mod=MOD, pow="pow(x, y)", min="x < y ? x : y", max="x > y ? x : y",
           atan2="Math.atan2(x, y)", hypot="Math.sqrt(x * x + y * y)", lt="x < y ? 1 : 0", le="x <= y ? 1 : 0", gt="x > y ? 1 : 0", ge="x >= y ? 1 : 0", eq="x === y ? 1 : 0", ne="x !== y ? 1 : 0",
           and_="x & y", or_="x | y", xor="x ^ y")
ONE = dict(sin="Math.sin(x)", cos="Math.cos(x)", tan="Math.tan(x)", exp="Math.exp(x)", log="Math.log(x)", sqrt="Math.sqrt(x)", abs="x < 0 ? -x : x", neg="-x", floor="Math.floor(x)", ceil="Math.ceil(x)",
           arctan="Math.atan(x)", arcsin="Math.asin(x)", arccos="Math.acos(x)", sign="Math.sign(x)", tanh="Math.tanh(x)", rint="even(x)")


def text():
    out = ["const pow = (x, y) => y === 2 ? x * x : y === .5 ? Math.sqrt(x) : y === 3 ? x * x * x : Math.pow(x, y);",
           "const COMPARE = new Set(['lt', 'le', 'gt', 'ge', 'eq', 'ne']), FLOATS = new Set(['div', 'atan2', 'hypot']), BITS = new Set(['and_', 'or_', 'xor', 'min', 'max']);",
           "const SCALAR = {", *[f"  {k}: (x, y) => {('(' + e + ') === 1') if ' ? 1 : 0' in e else e}," for k, e in TWO.items()], "};", "const KERNEL = {"]
    for k, e in TWO.items():
        if k == "pow":
            s = ("s(o, a, y) { const n = o.length; if (y === 2) for (let i = 0; i < n; i++) o[i] = a[i] * a[i]; else if (y === .5) for (let i = 0; i < n; i++) o[i] = Math.sqrt(a[i]); "
                 "else if (y === 3) for (let i = 0; i < n; i++) o[i] = a[i] * a[i] * a[i]; else for (let i = 0; i < n; i++) o[i] = Math.pow(a[i], y); }")
        else:
            s = f"s(o, a, y) {{ for (let i = 0, n = o.length; i < n; i++) {{ const x = a[i]; o[i] = {e}; }} }}"
        out.append(f"  {k}: {{ {s},\n    r(o, x, b) {{ for (let i = 0, n = o.length; i < n; i++) {{ const y = b[i]; o[i] = {e}; }} }},\n"
                   f"    v(o, a, b) {{ for (let i = 0, n = o.length; i < n; i++) {{ const x = a[i], y = b[i]; o[i] = {e}; }} }},\n"
                   f"    b(o, p, n, a, i, s, b, j, t) {{ if (!t) {{ const y = b[j]; for (let k = 0; k < n; k++, i += s) {{ const x = a[i]; o[p + k] = {e}; }} }} "
                   f"else if (!s) {{ const x = a[i]; for (let k = 0; k < n; k++, j += t) {{ const y = b[j]; o[p + k] = {e}; }} }} "
                   f"else for (let k = 0; k < n; k++, i += s, j += t) {{ const x = a[i], y = b[j]; o[p + k] = {e}; }} }} }},")
    out += ["};", "const ONE = {", *[f"  {k}: {{ f: x => {e}, v(o, a) {{ for (let i = 0, n = o.length; i < n; i++) {{ const x = a[i]; o[i] = {e}; }} }} }}," for k, e in ONE.items()], "};"]
    return "\n".join(out)
