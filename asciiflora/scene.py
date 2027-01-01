"""Scene: actors add oriented points; the scene resolves depth, light and line.

Actors never choose colours. They add points with a material name and a tone
(0 = the dark end of that material, 1 = the light end). The look decides the rest.
"""
from __future__ import annotations

import math

import numpy as np

from .mathx import blur, f32, shine, unit

MATERIALS = ["petal", "petal_alt", "core", "stem", "leaf", "wing", "body", "mote"]
LIKE = {}          # material added by a plugin -> built-in material whose colours and characters it borrows


def add_material(name, like="petal"):
    """Register a material. A look or piece that does not mention it draws it like the given one."""
    if like not in MATERIALS:
        raise ValueError(f"material {name!r}: like = {like!r} is not one of {', '.join(MATERIALS)}")
    if name not in MATERIALS:
        MATERIALS.append(name)
    if name != like:
        LIKE[name] = like


class Scene:
    """World units: the frame is 10 units wide at zoom 1, y up, z towards the viewer."""

    def __init__(self, width, height, yaw=0.0, tilt=0.0, zoom=1.0, center=(0, 0, 0), distance=18.0, names=None):
        cy, sy, ct, st = math.cos(yaw), math.sin(yaw), math.cos(tilt), math.sin(tilt)
        ry = f32([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
        rx = f32([[1, 0, 0], [0, ct, -st], [0, st, ct]])
        self.m = rx @ ry
        self.view = self.m.T @ f32([0, 0, 1])
        self.w, self.h = width, height
        self.zoom, self.distance, self.center = zoom, distance, f32(center)
        self.parts = []
        self.index = {n: i for i, n in enumerate(names or MATERIALS)}
        self.move = None                                              # (points, normals, material) -> moved points and normals (actor.motion)
        self.reveal = 1.0                                             # below 1 only this share of the actor has surfaced
        self.patch = (.06, .10)                                       # size of one character in world units
        self.ink = False                                              # True = the look prints dark characters on paper
        self.skin = {}                                                # material -> private variant of the actor being drawn

    @property
    def px(self):
        """Raster pixels per world unit at the focal plane. Use it to pick point density."""
        return self.w / 10 * self.zoom

    def add(self, pos, nrm, material, tone, keep=None):
        """pos/nrm: (..., 3); tone: scalar or (...). keep: optional boolean mask."""
        if material not in self.index:
            raise ValueError(f"unknown material {material!r}: use one of {', '.join(MATERIALS)}, or register it with add_material")
        pos, nrm = f32(pos), f32(nrm)
        if pos.shape[-1:] != (3,) or nrm.shape[-1:] != (3,):
            raise ValueError(f"scene.add needs points and normals shaped (..., 3), got {pos.shape} and {nrm.shape}")
        tone = np.broadcast_to(f32(tone), pos.shape[:-1]).ravel()
        pos, nrm = pos.reshape(-1, 3), np.broadcast_to(nrm, pos.shape).reshape(-1, 3)
        if keep is not None:
            keep = np.broadcast_to(keep, tone.shape if np.ndim(keep) == 1 else np.shape(keep)).ravel()
            pos, nrm, tone = pos[keep], nrm[keep], tone[keep]
        if self.move and len(pos):
            pos, nrm = self.move(pos, nrm, material)
        if self.reveal < 1:                                           # patches about as large as a character, always in the same order
            cell = np.floor(pos[:, :2] / self.patch).astype(np.int64)
            chance = np.modf(np.abs(np.sin(cell[:, 0] * 12.9898 + cell[:, 1] * 78.233)) * 43758.5453)[0]
            keep = chance < self.reveal
            pos, nrm, tone = pos[keep], nrm[keep], tone[keep]
        if len(pos):
            self.parts.append((f32(pos), f32(nrm), tone, np.full(len(pos), self.index[self.skin.get(material, material)], np.int16)))

    def glow(self, level, on=None):
        """Normals and tone of something that must be seen against the ground, 0..1: bright in the dark, dark on paper. For snow, stars, thin lines.

        scene.add(points, *scene.glow(.8, "petal")) does it in one step."""
        level = np.clip(f32(level), 0, 1)
        level = 1 - level if self.ink else level
        return (shine(level), level) if on is None else (shine(level), on, level)

    def project(self, pos):
        """World points -> x, y in raster pixels and the distance from the camera."""
        q = (pos - self.center) @ self.m.T
        z = self.distance - q[:, 2]
        f = self.zoom * self.distance / np.maximum(z, .5) * self.w / 10
        return self.w / 2 + q[:, 0] * f, self.h / 2 - q[:, 1] * f, z

    def resolve(self, light):
        """Returns buffers (h, w): cover, tone, material, light, line, rim, and who = the number of the point in front."""
        h, w = self.h, self.w
        cover = np.zeros(h * w, bool)
        tone, lum, depth = (np.zeros(h * w, np.float32) for _ in range(3))
        mat = np.full(h * w, -1, np.int16)
        nbuf = np.zeros((h * w, 3), np.float32)
        if not self.parts:
            z = np.zeros((h, w), np.float32)
            return dict(cover=z, tone=z, mat=mat.reshape(h, w), light=z, line=z, rim=z)
        pos, nrm, tn, mt = (np.concatenate(x) for x in zip(*self.parts))
        x, y, z = self.project(pos)
        ok = np.flatnonzero((x > 0) & (x < w - 2) & (y > 0) & (y < h - 2) & (z > .6))
        ok = ok[np.argsort(-z[ok])]                                  # far to near: the nearest point writes last
        base = y[ok].astype(np.int32) * w + x[ok].astype(np.int32)
        who = np.full(h * w, -1, np.int32)
        who[(base[:, None] + np.array([0, 1, w, w + 1], np.int32)).ravel()] = np.repeat(ok.astype(np.int32), 4)
        cover = who >= 0
        win = who[cover]

        # light, on visible points only
        key = unit(self.m.T @ unit(light["key"]))                    # the lamp follows the camera
        n = nrm[win]
        n = n * np.where(n @ self.view < 0, -1, 1)[:, None]
        d = n @ key
        shade = self._shadow(pos, pos[win], key, light.get("softness", .10)) if light["shadow"] > 0 else 1.0
        shade = 1 - light["shadow"] * (1 - shade)
        fill = .5 + .5 * (n @ unit(self.m.T @ f32([.7, -.2, .5])))
        lum[cover] = (light["ambient"] * (.6 + .4 * fill) + light["diffuse"] * np.clip(d, 0, 1) * shade
                      + light["through"] * np.clip(-d, 0, 1) * (.4 + .6 * shade))
        tone[cover], mat[cover], depth[cover], nbuf[cover] = tn[win], mt[win], z[win], n
        cov = f32(cover.reshape(h, w))
        lum, depth, nbuf = lum.reshape(h, w), depth.reshape(h, w), nbuf.reshape(h, w, 3)

        # occlusion in the folds
        near = np.where(cov > 0, self.distance + 8 - depth, 0) * self.zoom
        for r, k in ((3, 1.3), (10, .5)):
            mean = blur(near, r) / np.maximum(blur(cov, r), 1e-3)
            lum *= 1 - np.clip((mean - near) * k, 0, .7) * cov * light["occlusion"]

        # line: silhouettes and overlaps, like a pen drawing
        dz, rim = np.zeros_like(depth), np.zeros_like(depth)
        for ax in (0, 1):
            for step in (1, -1):
                beside = np.roll(cov, step, ax)
                dz = np.maximum(dz, (np.roll(depth, step, ax) - depth) * beside)
                rim = np.maximum(rim, 1 - beside)
        line = np.clip(dz * self.zoom * 5 - .35, 0, 1) * cov          # overlaps inside the subject
        rim = rim * cov                                               # outline against the ground
        return dict(cover=cov, tone=tone.reshape(h, w), mat=mat.reshape(h, w), light=lum, line=line, rim=rim, who=who.reshape(h, w))

    def _shadow(self, pos, at, key, softness):
        """Depth map from the lamp: 1 = lit, 0 = in shadow."""
        a = unit(np.cross(key, f32([.1, .95, .3])))
        b = np.cross(key, a)
        n, half = 420, 9.0 / max(self.zoom, .6)
        def uv(p):
            p = p - self.center
            return (np.clip((p @ a / half * .5 + .5) * n, 0, n - 1).astype(np.int32),
                    np.clip((p @ b / half * .5 + .5) * n, 0, n - 1).astype(np.int32), p @ key)
        u, v, d = uv(pos)
        o = np.argsort(d)
        grid = np.full(n * n, -99, np.float32)
        grid[v[o] * n + u[o]] = d[o]
        u, v, d = uv(at)
        total = np.zeros(len(at), np.float32)
        for du, dv in ((0, 0), (2, 1), (-1, 2), (-2, -1), (1, -2)):
            g = grid[np.clip(v + dv, 0, n - 1) * n + np.clip(u + du, 0, n - 1)]
            total += np.clip(1 - (g - d - softness) / (softness * 2), 0, 1)
        return total / 5
