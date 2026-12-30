"""Compiles the drawing code of the engine from Python to JavaScript, so that the website needs no Python.

    python site/js/compile.py            write site/js/out/

Python stays the only source: flowers, figures, cards and plugins are edited there. This is not a compiler for any Python, but for the plain
style the engine is written in. What it does not know it refuses, with file and line. The array library is nd.js, the rest of Python py.js.
"""
from __future__ import annotations

import ast
import builtins
import glob
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path[:0] = [HERE]
import kernels  # noqa: E402

TEXT = {"append", "extend", "insert", "get", "items", "keys", "values", "setdefault", "pop", "update", "clear", "copy", "split", "join", "strip", "lstrip", "rstrip", "startswith", "endswith", "lower", "upper",
        "title", "isdigit", "isspace", "replace", "removesuffix", "removeprefix", "partition", "index", "count"}
OPS = {"Add": "add", "Sub": "sub", "Mult": "mul", "Div": "div", "FloorDiv": "floordiv", "Mod": "modulo", "Pow": "pow", "MatMult": "at", "BitAnd": "and", "BitOr": "or", "BitXor": "xor"}
SAME = {"Add": "add", "Sub": "sub", "Mult": "mul", "Div": "div", "FloorDiv": "floordiv", "Mod": "mod", "Pow": "pow", "BitAnd": "and_", "BitOr": "or_", "BitXor": "xor"}
CMP = {"Lt": "lt", "LtE": "le", "Gt": "gt", "GtE": "ge", "Eq": "eq", "NotEq": "ne"}
RESERVED = set("new in with this var let const function default static void delete case switch eval arguments typeof class enum export extends import super return throw try catch finally do instanceof package private protected public interface implements yield await null true false $".split())
BUILTINS = set(dir(builtins))
ERRORS = {"ValueError", "NotImplementedError", "KeyError"}


class Unknown(Exception):
    pass


def js(name):
    return name + "_" if name in RESERVED else name


class Module:
    def __init__(self, path, skip=()):
        self.path, self.skip = path, set(skip)
        with open(path, encoding="utf-8") as f:
            self.tree = ast.parse(f.read())
        self.methods = {f.name for c in ast.walk(self.tree) if isinstance(c, ast.ClassDef) for f in c.body if isinstance(f, ast.FunctionDef)}
        self.outside, self.scopes, self.self_name = set(), [], None

    def no(self, node, why):
        raise Unknown(f"{os.path.relpath(self.path, ROOT)}:{node.lineno}: {why}")

    # ---------- names ----------
    @staticmethod
    def targets(t):
        if isinstance(t, ast.Name):
            yield t.id
        elif isinstance(t, (ast.Tuple, ast.List)):
            for x in t.elts:
                yield from Module.targets(x)
        elif isinstance(t, ast.Starred):
            yield from Module.targets(t.value)

    def assigned(self, body):
        """Names that a block of code gives a value, without those of functions inside it."""
        out = {}
        def visit(n):
            if isinstance(n, (ast.FunctionDef, ast.ClassDef)):
                out[n.name] = 1
                return
            if isinstance(n, (ast.Lambda, ast.ListComp, ast.GeneratorExp, ast.DictComp, ast.SetComp)):
                return
            if isinstance(n, ast.Assign):
                for t in n.targets:
                    out.update(dict.fromkeys(self.targets(t)))
            elif isinstance(n, (ast.AugAssign, ast.For, ast.AnnAssign)):
                out.update(dict.fromkeys(self.targets(n.target)))
            for c in ast.iter_child_nodes(n):
                visit(c)
        for n in body:
            visit(n)
        return out

    def name(self, id_):
        if any(id_ in s for s in self.scopes):
            return js(id_)
        if id_ in ("np", "math"):
            return "$." + id_
        if id_ in ERRORS:
            return "$." + id_
        if id_ in BUILTINS:
            return "$.b." + id_
        self.outside.add(id_)
        return js(id_)

    # ---------- expressions ----------
    def x(self, n):
        f = getattr(self, "x_" + type(n).__name__, None)
        if not f:
            self.no(n, f"{type(n).__name__} is not supported")
        return f(n)

    def x_Constant(self, n):
        v = n.value
        if v is None or isinstance(v, bool):
            return {None: "null", True: "true", False: "false"}[v]
        if v is ...:
            return "$.E"
        if isinstance(v, str):
            return json.dumps(v, ensure_ascii=False)
        if isinstance(v, (int, float)):
            return repr(v)
        if isinstance(v, complex):
            return f"{{im: {v.imag:g}}}"
        self.no(n, f"constant {v!r}")

    def x_Name(self, n):
        return "self" if n.id == self.self_name else self.name(n.id)

    def x_Attribute(self, n):
        if isinstance(n.value, ast.Name) and n.value.id == "np" and n.attr in ("sum", "min", "max"):
            return "$.np." + n.attr
        if n.attr == "__dict__":
            return f"$.fields({self.x(n.value)})"
        o = self.x(n.value)
        return f"$.getattr({o}, {json.dumps(n.attr)})" if n.attr in self.methods else f"{o}.{n.attr}"

    def number(self, n):
        """Is this surely a plain number? Then it needs no help from the array library."""
        if isinstance(n, ast.Constant):
            return isinstance(n.value, (int, float)) and not isinstance(n.value, bool)
        if isinstance(n, ast.BinOp):
            return type(n.op).__name__ in ("Add", "Sub", "Mult", "Div") and self.number(n.left) and self.number(n.right)
        if isinstance(n, ast.UnaryOp):
            return isinstance(n.op, ast.USub) and self.number(n.operand)
        if isinstance(n, ast.Call):
            return isinstance(n.func, ast.Attribute) and isinstance(n.func.value, ast.Name) and n.func.value.id == "math" or isinstance(n.func, ast.Name) and n.func.id in ("int", "float", "len")
        return isinstance(n, ast.Attribute) and ast.unparse(n) in ("math.pi", "math.tau", "np.pi")

    def x_BinOp(self, n):
        op = type(n.op).__name__
        if isinstance(n.right, ast.Constant) and isinstance(n.right.value, complex):              # n * 1j in np.mgrid: that many steps
            return f"{{im: {self.x(n.left)}}}"
        a, b = self.x(n.left), self.x(n.right)
        if self.number(n):
            return f"({a} {dict(Add='+', Sub='-', Mult='*', Div='/')[op]} {b})"
        return f"$.{OPS[op]}({a}, {b})"

    def x_UnaryOp(self, n):
        v = self.x(n.operand)
        if isinstance(n.op, ast.Not):
            return f"!{self.test(n.operand)}"
        if isinstance(n.op, ast.USub):
            return f"(-{v})" if self.number(n.operand) else f"$.neg({v})"
        return f"$.inv({v})" if isinstance(n.op, ast.Invert) else v

    def test(self, n):
        """As a condition of JavaScript, where empty lists count as true."""
        if isinstance(n, ast.UnaryOp) and isinstance(n.op, ast.Not):
            return "!" + self.test(n.operand)
        if isinstance(n, ast.BoolOp):
            return "(" + (" && " if isinstance(n.op, ast.And) else " || ").join(map(self.test, n.values)) + ")"
        if isinstance(n, ast.Compare) and type(n.ops[0]).__name__ in ("Is", "IsNot", "In", "NotIn"):
            return self.x(n)
        return f"$.truth({self.x(n)})"

    def x_BoolOp(self, n):
        out = self.x(n.values[-1])
        for v in reversed(n.values[:-1]):
            out = f"$.{'both' if isinstance(n.op, ast.And) else 'either'}({self.x(v)}, () => {out})"
        return out

    def x_Compare(self, n):
        out, left = [], self.x(n.left)
        for op, c in zip(n.ops, n.comparators):
            right, k = self.x(c), type(op).__name__
            if k in ("Is", "IsNot"):
                out.append(f"({left} {'===' if k == 'Is' else '!=='} {right})")
            elif k in ("In", "NotIn"):
                out.append(f"{'!' if k == 'NotIn' else ''}$.has({right}, {left})")
            else:
                out.append(f"$.{CMP[k]}({left}, {right})")
            left = right
        return out[0] if len(out) == 1 else "(" + " && ".join(out) + ")"

    def x_IfExp(self, n):
        return f"({self.test(n.test)} ? {self.x(n.body)} : {self.x(n.orelse)})"

    def items(self, elts):
        return ", ".join(f"...$.it({self.x(e.value)})" if isinstance(e, ast.Starred) else self.x(e) for e in elts)

    def x_List(self, n):
        return f"[{self.items(n.elts)}]"

    x_Tuple = x_List

    def x_Set(self, n):
        return f"new Set([{self.items(n.elts)}])"

    def x_Dict(self, n):
        return "$.dict(" + ", ".join(f"[{self.x(k)}, {self.x(v)}]" if k else self.x(v) for k, v in zip(n.keys, n.values)) + ")"

    def x_Slice(self, n):
        return "$.S(" + ", ".join(self.x(v) if v else "null" for v in (n.lower, n.upper, n.step)) + ")"

    def index(self, s):
        return ", ".join(map(self.x, s.elts)) if isinstance(s, ast.Tuple) else self.x(s)

    def x_Subscript(self, n):
        if ast.unparse(n.value) == "np.mgrid":
            return f"$.np.mgrid.grid({self.index(n.slice)})"
        return f"$.get({self.x(n.value)}, {self.index(n.slice)})"

    def x_JoinedStr(self, n):
        out = []
        for v in n.values:
            if isinstance(v, ast.Constant):
                out.append(json.dumps(v.value, ensure_ascii=False))
            else:
                how = self.x(v.format_spec) if v.format_spec else '""'
                out.append(f"$.fmt({self.x(v.value)}, {how}, {json.dumps('r' if v.conversion == 114 else '')})")
        return "(" + " + ".join(out or ['""']) + ")"

    def comp(self, n, body):
        """for ... if ... of a comprehension"""
        code, depth = "", 0
        for g in n.generators:
            src = self.x(g.iter)
            self.scopes.append(dict.fromkeys(self.targets(g.target)))
            depth += 1
            code += f"for (const {self.pattern(g.target)} of $.it({src})) " + "".join(f"if ({self.test(c)}) " for c in g.ifs)
        out = f"(() => {{ {body[0]} {code}{body[1]()} return $o; }})()"
        del self.scopes[-depth:]
        return out

    def x_ListComp(self, n):
        return self.comp(n, ("const $o = [];", lambda: f"$o.push({self.x(n.elt)});"))

    x_GeneratorExp = x_ListComp

    def x_SetComp(self, n):
        return self.comp(n, ("const $o = new Set();", lambda: f"$o.add({self.x(n.elt)});"))

    def x_DictComp(self, n):
        return self.comp(n, ("const $o = $.dict();", lambda: f"$o.set({self.x(n.key)}, {self.x(n.value)});"))

    def pattern(self, t):
        if isinstance(t, ast.Name):
            return js(t.id)
        if isinstance(t, ast.Starred):
            return "..." + self.pattern(t.value)
        if isinstance(t, (ast.Tuple, ast.List)):
            return "[" + ", ".join(map(self.pattern, t.elts)) + "]"
        self.no(t, "target")

    def x_Lambda(self, n):
        return self.function(n.args, None, n)

    def x_Call(self, n):
        f, args = n.func, self.items(n.args)
        if isinstance(f, ast.Call) and isinstance(f.func, ast.Name) and f.func.id == "super":
            self.no(n, "super without a method")
        if isinstance(f, ast.Attribute) and isinstance(f.value, ast.Call) and isinstance(f.value.func, ast.Name) and f.value.func.id == "super":
            return f"super.{f.attr}({args})"
        named = ""
        if n.keywords:
            named = "$.kw(" + ", ".join(f"{{{json.dumps(k.arg)}: {self.x(k.value)}}}" if k.arg else self.x(k.value) for k in n.keywords) + ")"
        if isinstance(f, ast.Attribute):
            known = isinstance(f.value, ast.Name) and f.value.id in ("np", "math") or ast.unparse(f.value) in ("np.linalg", "np.random")
            o = self.x(f.value)
            if known:
                return f"$.call({o}.{f.attr}, null, [{args}], {named})" if named else f"{o}.{f.attr}({args})"
            if named:
                return f"$.method({o}, {json.dumps(f.attr)}, [{args}], {named})"
            return f"$.m({o}, {json.dumps(f.attr)}{', ' if args else ''}{args})" if f.attr in TEXT else f"{o}.{f.attr}({args})"
        g = self.x(f)
        if named:
            return f"$.call({g}, null, [{args}], {named})"
        return f"new {g}({args})" if isinstance(f, ast.Name) and (f.id[0].isupper() and len(f.id) > 1 or f.id in ERRORS) else f"{g}({args})"

    # ---------- functions ----------
    def function(self, a, body, node, method=False):
        names = [p.arg for p in (*a.posonlyargs, *a.args)]
        old = self.self_name
        if method:
            self.self_name, names = names[0], names[1:]
        opt = {}
        for p, d in zip(reversed(a.args), reversed(a.defaults)):
            opt[p.arg] = self.x(d)
        for p, d in zip(a.kwonlyargs, a.kw_defaults):
            if d:
                opt[p.arg] = self.x(d)
        only = [p.arg for p in a.kwonlyargs]
        rest, more = a.vararg and a.vararg.arg, a.kwarg and a.kwarg.arg
        every = names + ([rest] if rest else []) + only + ([more] if more else [])
        self.scopes.append(dict.fromkeys(every))
        if body is None:
            code = f"return {self.x(node.body)};"
        else:
            own = {k: 1 for k in self.assigned(body) if k not in every}
            self.scopes[-1].update(own)
            code = ("let " + ", ".join(map(js, own)) + ";\n" if own else "") + self.block(body)
        self.scopes.pop()
        self.self_name = old
        sig = f"[{', '.join(map(json.dumps, names))}], {{{', '.join(f'{json.dumps(k)}: () => {v}' for k, v in opt.items())}}}"
        if rest or only or more:
            sig += f", {json.dumps(rest)}, {json.dumps(only)}, {json.dumps(more)}"
            head, code = "...$a", f"let [{', '.join(map(js, every))}] = $.sort($a, $f.$sig);\n" + code
        else:
            head = ", ".join(js(p) + (f" = {opt[p]}" if p in opt else "") for p in names)
        if method:
            return head, code, sig, bool(rest or only or more)
        if rest or only or more:
            return f"(() => {{ const $f = ({head}) => {{ {code} }}; return $.def($f, {sig}); }})()"
        return f"$.def(({head}) => {{ {code} }}, {sig})"

    # ---------- statements ----------
    def block(self, body):
        return "\n".join(self.s(n) for n in body)

    def s(self, n):
        f = getattr(self, "s_" + type(n).__name__, None)
        if not f:
            self.no(n, f"{type(n).__name__} is not supported")
        return f(n)

    def s_Expr(self, n):
        return "" if isinstance(n.value, ast.Constant) else self.x(n.value) + ";"

    def s_Pass(self, n):
        return ""

    def s_Return(self, n):
        return f"return {self.x(n.value) if n.value else ''};"

    def s_Continue(self, n):
        return "continue;"

    def s_Break(self, n):
        return "break;"

    def s_Raise(self, n):
        return f"throw {self.x(n.exc)}{'()' if isinstance(n.exc, ast.Name) else ''};".replace("throw $.NotImplementedError()", "throw new $.NotImplementedError()")

    def store(self, t, value):
        if isinstance(t, ast.Name):
            return f"{js(t.id)} = {value};"
        if isinstance(t, ast.Attribute):
            return f"{self.x(t.value)}.{t.attr} = {value};"
        if isinstance(t, ast.Subscript):
            return f"$.set({self.x(t.value)}, [{self.index(t.slice)}], {value});"
        if isinstance(t, ast.Starred):
            self.no(t, "starred target")
        if all(isinstance(x, (ast.Name, ast.Tuple)) for x in t.elts):
            return f"[{', '.join(self.pattern(x) for x in t.elts)}] = $.it({value});"
        k = "$t" + str(t.lineno)
        return f"{{ const {k} = [...$.it({value})]; " + " ".join(self.store(x, f"{k}[{i}]") for i, x in enumerate(t.elts)) + " }"

    def s_Assign(self, n):
        v = self.x(n.value)
        if len(n.targets) == 1:
            return self.store(n.targets[0], v)
        return f"{{ const $v = {v}; " + " ".join(self.store(t, "$v") for t in n.targets) + " }"

    def s_AugAssign(self, n):
        op, v = SAME.get(type(n.op).__name__) or self.no(n, "operator"), self.x(n.value)
        if isinstance(n.target, ast.Subscript):
            o, i = self.x(n.target.value), self.index(n.target.slice)
            return f"{{ const $a = {o}, $i = [{i}]; $.set($a, $i, $.inplace({json.dumps(op)}, $.get($a, ...$i), {v})); }}"
        return self.store(n.target, f"$.inplace({json.dumps(op)}, {self.x(n.target)}, {v})")

    def s_If(self, n):
        return f"if ({self.test(n.test)}) {{\n{self.block(n.body)}\n}}" + (f" else {{\n{self.block(n.orelse)}\n}}" if n.orelse else "")

    def s_For(self, n):
        if n.orelse:
            self.no(n, "for ... else")
        if isinstance(n.target, ast.Name):
            return f"for ({js(n.target.id)} of $.it({self.x(n.iter)})) {{\n{self.block(n.body)}\n}}"
        return f"for (const $e of $.it({self.x(n.iter)})) {{ {self.store(n.target, '$e')}\n{self.block(n.body)}\n}}"

    def s_While(self, n):
        return f"while ({self.test(n.test)}) {{\n{self.block(n.body)}\n}}"

    def s_FunctionDef(self, n):
        code = self.function(n.args, n.body, n)
        for d in reversed(n.decorator_list):
            code = f"$.call($.lru_cache, null, [], {{}})({code})" if "lru_cache" in ast.unparse(d) else f"{self.x(d)}({code})"
        return f"{js(n.name)} = {code};"

    def s_ClassDef(self, n):
        base = self.x(n.bases[0]) if n.bases else "$.Obj"
        body, params, after, attrs = [], [], [], []
        self.scopes.append({})
        for f in n.body:
            if isinstance(f, ast.FunctionDef):
                kinds = [ast.unparse(d) for d in f.decorator_list]
                if "staticmethod" in kinds:
                    after.append(f"{n.name}.{f.name} = {n.name}.prototype.{f.name} = {self.function(f.args, f.body, f)};")
                    continue
                head, code, sig, complex_ = self.function(f.args, f.body, f, method=True)
                if complex_:
                    code = f"const $f = {n.name}.prototype.{f.name};\n" + code
                body.append(f"{'get ' if 'property' in kinds else ''}{f.name}({head}) {{ const self = this; {code} }}")
                if "property" not in kinds:
                    after.append(f"$.def({n.name}.prototype.{f.name}, {sig});")
            elif isinstance(f, ast.AnnAssign) and f.value is not None:
                params.append(f"[{json.dumps(f.target.id)}, {self.x(f.value)}, {json.dumps(ast.unparse(f.annotation))}]")
            elif isinstance(f, ast.Assign):
                attrs.append(f"{json.dumps(f.targets[0].id)}: {self.x(f.value)}")
            elif not (isinstance(f, ast.Expr) and isinstance(f.value, ast.Constant)):
                self.no(f, "in a class")
        self.scopes.pop()
        code = f"{n.name} = class {n.name} extends {base} {{\n" + "\n".join(body) + "\n};\n" + "\n".join(after)
        if attrs:
            code += f"\n$.attrs({n.name}, {{{', '.join(attrs)}}});"
        for d in reversed(n.decorator_list):
            code += f"\n{n.name}.$own = [{', '.join(params)}];\n{self.x(d)}({n.name});"
        return code

    def s_Import(self, n):
        return ""

    s_ImportFrom = s_Import

    def compile(self):
        body = [n for n in self.tree.body if not (getattr(n, "name", None) in self.skip or isinstance(n, (ast.Assign, ast.AnnAssign)) and set(self.targets(n.targets[0] if isinstance(n, ast.Assign) else n.target)) & self.skip)]
        own = self.assigned(body)
        self.scopes = [own]
        code = self.block(body)
        names = ", ".join(map(js, own))
        return (f"// Compiled from {os.path.relpath(self.path, ROOT)} by site/js/compile.py. Edit that file, not this one.\n"
                f"export default ($, {{ {', '.join(sorted(map(js, self.outside)))} }}) => {{\nlet {names};\n{code}\nreturn {{ {names} }};\n}};\n")


# written by hand in core.js, because the browser only draws: checking and describing happen while the site is built
BASE = {"ACTORS", "COLLECTIONS", "REPEAT", "Wind", "param", "actor", "add_collection", "describe", "check_keys", "Stage"}
FAST = {"f32", "unit", "blur", "rgb", "gradient"}


def build(out):
    os.makedirs(out, exist_ok=True)
    def write(name, text):
        with open(os.path.join(out, name), "w", encoding="utf-8") as f:
            f.write(text)
    for name in ("random.js", "py.js", "font.js", "draw.js", "core.js", "piece.js", "card.js", "trace.js", "raster.js"):
        if os.path.exists(os.path.join(HERE, name)):
            with open(os.path.join(HERE, name), encoding="utf-8") as f:
                write(name, f.read())
    with open(os.path.join(HERE, "nd.js"), encoding="utf-8") as f:
        write("nd.js", f.read().replace("/*KERNELS*/", kernels.text()))
    write("facts.js", "// Written by site/js/compile.py from the engine itself.\nexport default " + json.dumps(facts(), ensure_ascii=False) + ";\n")
    engine = os.path.join(ROOT, "asciiflora")
    from asciiflora.scroll import Scroll
    write("engine.txt", "\n".join(Scroll._read("engine", ROOT, "")))
    for path, skip in ((os.path.join(engine, "mathx.py"), FAST), (os.path.join(engine, "actors", "base.py"), BASE), (os.path.join(engine, "actors", "flora.py"), ()), (os.path.join(engine, "actors", "fauna.py"), ()),
                       *((p, ()) for p in sorted(glob.glob(os.path.join(ROOT, "plugins", "*.py"))))):
        write("c_" + os.path.basename(path)[:-3] + ".js", Module(path, skip).compile())


def facts():
    """Tables that the browser needs and that Python writes better: looks, sections, character sets, which plugin brings what."""
    sys.path[:0] = [os.path.join(ROOT, "site"), ROOT]
    import bridge
    from asciiflora import glyphs, looks, piece
    from asciiflora.actors import ACTORS, REPEAT, describe
    if not bridge.PLUGINS:
        bridge.start(os.path.join(ROOT, "site", "fonts"), os.path.join(ROOT, "plugins"))
    plain = lambda table: {k: v[0] for k, v in table.items()}
    whole = {k for a in ACTORS.values() for d in describe(a).values() for k, v in (d.get("keys") or {}).items() if type(v[0]) is int}
    fonts = {}
    for path in glob.glob(os.path.join(ROOT, "plugins", "*.py")):                                 # every font is a download, so only what is used is fetched
        with open(path, encoding="utf-8") as f:
            text = f.read()
        fonts[os.path.basename(path)[:-3]] = [r for r in ("mono-bold", "serif", "italic") if f'"{r}"' in text]
    return dict(fonts=fonts, looks=looks.LOOKS, sets=glyphs.SETS, sections={k: plain(v) for k, v in piece.SECTIONS.items()}, caption=plain(piece.CAPTION), repeat=plain(REPEAT), whole=sorted(whole),
                plugins={k: v.removesuffix(".py") for k, v in bridge.PLUGINS.items()})


if __name__ == "__main__":                                              # compile.py [folder [own plugins ...]]
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, "out")
    build(out)
    for i, path in enumerate(sys.argv[2:]):                              # a piece's own plugins, for asciiflora/card.py
        with open(os.path.join(out, f"own_{i}.js"), "w", encoding="utf-8") as f:
            f.write(Module(path, ()).compile())
