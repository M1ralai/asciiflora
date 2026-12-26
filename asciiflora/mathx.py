"""Small numeric helpers shared by the engine and the actors."""
from __future__ import annotations

import math

import numpy as np

TAU = math.tau
GOLDEN = math.pi * (3 - math.sqrt(5))


def f32(x):
    return np.asarray(x, np.float32)


def smooth(lo, hi, x):
    """Smoothstep. Works with lo > hi for a falling edge."""
    x = np.clip((f32(x) - lo) / (hi - lo), 0, 1)
    return x * x * (3 - 2 * x)


def ease(x):
    """Slow-in, slow-out (quintic). The default for every entrance."""
    x = min(max(float(x), 0.0), 1.0)
    return x * x * x * (x * (6 * x - 15) + 10)


def span(t, start, end):
    """Eased 0..1 progress of t through [start, end]."""
    return 1.0 if end <= start and t >= start else ease((t - start) / max(end - start, 1e-6))


def lerp(a, b, t):
    return a + (b - a) * t


def unit(v):
    v = f32(v)
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-8)


def frame_of(axis, spin=0.0):
    """Rotation whose rows are (side, other, axis): local +z points along axis."""
    axis = unit(axis)
    ref = f32([0, 1, 0]) if abs(axis[1]) < 0.95 else f32([1, 0, 0])
    a = unit(np.cross(ref, axis))
    b = np.cross(axis, a)
    c, s = math.cos(spin), math.sin(spin)
    return f32(np.stack([c * a + s * b, c * b - s * a, axis]))


def turn_about(axis, angle):
    """Rotation matrix for row vectors: p @ turn_about(axis, angle)."""
    x, y, z = unit(axis)
    k = f32([[0, z, -y], [-z, 0, x], [y, -x, 0]])
    return f32(np.eye(3) + math.sin(angle) * k + (1 - math.cos(angle)) * k @ k)


def sheet_normals(p):
    """Normals of a (..., rows, cols, 3) surface grid."""
    return unit(np.cross(np.gradient(p, axis=-3), np.gradient(p, axis=-2)))


def bezier(points, n):
    p = f32(points)
    t = np.linspace(0, 1, n, dtype=np.float32)[:, None]
    return (1 - t) ** 3 * p[0] + 3 * t * (1 - t) ** 2 * p[1] + 3 * t * t * (1 - t) * p[2] + t ** 3 * p[3]


def spline(points, n):
    """Catmull-Rom curve through the points."""
    p = f32(points)
    p = np.concatenate([2 * p[:1] - p[1:2], p, 2 * p[-1:] - p[-2:-1]])
    u = np.linspace(0, len(p) - 3 - 1e-4, n)
    k = u.astype(int)
    f = f32(u - k)[:, None]
    a, b, c, d = p[k], p[k + 1], p[k + 2], p[k + 3]
    return .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f ** 2 + (3 * b - a - 3 * c + d) * f ** 3)


def tube(path, radius, around=12):
    """Points and normals of a tube along a path."""
    tan = unit(np.gradient(path, axis=0))
    a = unit(np.cross(tan, f32([.3, .1, .95])))
    b = np.cross(a, tan)
    th = np.linspace(0, TAU, around, endpoint=False, dtype=np.float32)[None, :, None]
    n = a[:, None] * np.cos(th) + b[:, None] * np.sin(th)
    r = np.broadcast_to(f32(radius), len(path))[:, None, None]
    return path[:, None] + n * r, n


def revolve(profile, around, rings=None):
    """Surface of revolution around the y axis. profile: [[radius, height], ...] from bottom to top.
    -> points (rings, around, 3) and their normals. Good for vases, lamps, fruit, candles."""
    c = spline(profile, rings or around)
    th = np.linspace(0, TAU, around, endpoint=False, dtype=np.float32)
    d = np.gradient(c, axis=0)
    ring = f32(np.stack([np.cos(th), 0 * th, np.sin(th)], -1))
    up = f32([0, 1, 0])
    return c[:, None, :1] * ring + c[:, None, 1:] * up, unit(d[:, None, 1:] * ring - d[:, None, :1] * up)


def ellipsoid(radii, n):
    """Points (n, 2n, 3) and normals of an egg shape around the origin. radii: [x, y, z]."""
    v, a = np.meshgrid(np.linspace(0, np.pi, n, dtype=np.float32), np.linspace(0, TAU, 2 * n, endpoint=False, dtype=np.float32), indexing="ij")
    ball = f32(np.stack([np.sin(v) * np.cos(a), np.cos(v), np.sin(v) * np.sin(a)], -1))
    return ball * f32(radii), unit(ball / f32(radii))


LAMP = f32([-.55, .62, .56]) / math.sqrt(.55 ** 2 + .62 ** 2 + .56 ** 2)
_AWAY = f32([0, 0, 1]) - LAMP * LAMP[2]
_AWAY = _AWAY / np.linalg.norm(_AWAY)


def shine(level):
    """Normals for something painted or glowing: it looks as bright as level (0..1) wherever it stands, not as its shape would catch the light."""
    k = np.clip(f32(level), 0, 1)[..., None]
    return f32(LAMP * k + _AWAY * np.sqrt(1 - k * k))


def blur(a, r):
    """Two-pass box blur over the first two axes."""
    if r < 1:
        return a
    for ax in (0, 1, 0, 1):
        pad = [(0, 0)] * a.ndim
        pad[ax] = (r + 1, r)
        c = np.cumsum(np.pad(a, pad, mode="edge"), axis=ax, dtype=np.float64)
        n = a.shape[ax]
        hi, lo = np.arange(2 * r + 1, 2 * r + 1 + n), np.arange(n)
        a = f32((np.take(c, hi, ax) - np.take(c, lo, ax)) / (2 * r + 1))
    return a


def rgb(value):
    """'#rrggbb' -> float array 0..1."""
    v = value.lstrip("#")
    return f32([int(v[i:i + 2], 16) for i in (0, 2, 4)]) / 255


def gradient(stops, x):
    """Sample a list of hex colours at x in 0..1."""
    c = np.stack([rgb(s) for s in stops])
    if len(c) == 1:
        return np.broadcast_to(c[0], x.shape + (3,))
    u = np.clip(x, 0, 1) * (len(c) - 1)
    k = np.minimum(u.astype(int), len(c) - 2)
    return c[k] + (c[k + 1] - c[k]) * f32(u - k)[..., None]
