#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
make_nailong_glb.py
===================
Procedurally builds a round, toy-like "Nailong" (奶龙) character and writes it as a
single-mesh / single-primitive glTF 2.0 binary (.glb) for the three.js game 《拾星跃迁》.

Pure Python 3 standard library only (no numpy, no third-party packages).

Output contract (the game auto-rigs the first mesh geometry of the GLB):
  * 1 scene -> 1 node ("NailongRoot", identity) -> 1 mesh -> 1 primitive
  * attributes: POSITION (f32 vec3), NORMAL (f32 vec3, smooth), COLOR_0 (f32 vec3, linear RGB)
  * indices: uint16 when vertex count < 65536, otherwise uint32
  * material: PBR metallic-roughness, baseColorFactor [1,1,1,1], metallic 0.0, roughness 0.58
  * Y up, character faces +Z, symmetric about X = 0, feet on y = 0, total height exactly 1.00
  * T-pose: arms horizontal along +/-X inside the band y in [0.42, 0.52]

Usage:
    python make_nailong_glb.py                 # build + verify + mirror into _push2
    python make_nailong_glb.py --out some.glb  # custom output path (no mirroring)
    python make_nailong_glb.py --verify-only   # only re-read & check the default output
"""

import argparse
import hashlib
import json
import math
import os
import shutil
import struct
import sys

# --------------------------------------------------------------------------------------
# Paths
# --------------------------------------------------------------------------------------
HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(HERE)  # .../sky-hop-3d  (or .../_push2 for the mirrored copy)


def _resolve_default_out():
    """sky-hop-3d keeps assets/ at its root; the _push2 mirror keeps them under game/."""
    candidates = [
        os.path.join(PROJECT_DIR, "assets", "characters", "nailong.glb"),
        os.path.join(PROJECT_DIR, "game", "assets", "characters", "nailong.glb"),
    ]
    for cand in candidates:
        if os.path.isdir(os.path.dirname(cand)):
            return cand
    return candidates[0]


DEFAULT_OUT = _resolve_default_out()
WORKSPACE_DIR = os.path.dirname(PROJECT_DIR)
MIRROR_GLB = os.path.join(WORKSPACE_DIR, "_push2", "game", "assets", "characters", "nailong.glb")
MIRROR_SCRIPT = os.path.join(WORKSPACE_DIR, "_push2", "tools", "make_nailong_glb.py")
# Only mirror when this script really lives in sky-hop-3d/tools (not in its _push2 copy).
MIRROR_ENABLED = os.path.basename(PROJECT_DIR) == "sky-hop-3d"

GENERATOR = "sky-hop nailong builder"
ARM_Y_BAND = (0.42, 0.52)  # hard runtime constraint for the T-pose arm vertices

# --------------------------------------------------------------------------------------
# Colour helpers (sRGB hex -> linear float RGB)
# --------------------------------------------------------------------------------------


def _srgb_to_linear(u):
    return u / 12.92 if u <= 0.04045 else ((u + 0.055) / 1.055) ** 2.4


def hexlin(h):
    """'#RRGGBB' (sRGB) -> (r, g, b) floats in linear space."""
    h = h.lstrip("#")
    return tuple(_srgb_to_linear(int(h[i:i + 2], 16) / 255.0) for i in (0, 2, 4))


def lerp3(a, b, t):
    return (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)


def smoothstep(t):
    t = 0.0 if t < 0.0 else (1.0 if t > 1.0 else t)
    return t * t * (3.0 - 2.0 * t)


C_YELLOW = hexlin("#FFD23F")     # body / limbs
C_YELLOW_LT = hexlin("#FFE07A")  # snout, hands, feet
C_HEAD = hexlin("#FFD44A")       # head
C_CREAM = hexlin("#FFF0B8")      # belly / lower jaw
C_ORANGE = hexlin("#E8892B")     # horns / claws
C_SPIKE = hexlin("#E8962E")      # back spikes
C_TAILTIP = hexlin("#F09A2E")    # tail tip
C_WHITE = hexlin("#FFFFFF")      # eye whites / highlights
C_PUPIL = hexlin("#2B1B12")      # pupils
C_BROW = hexlin("#C97A22")       # eyebrows
C_BLUSH = hexlin("#FF9E6B")      # cheek blush
C_MOUTH = hexlin("#6B2A16")      # mouth cavity
C_TONGUE = hexlin("#FF7C7C")     # tongue
C_NOSTRIL = hexlin("#8A5A1E")    # nostrils

# --------------------------------------------------------------------------------------
# Low level geometry builders.  Every builder returns (verts, norms, tris[, colors]) with
# world-space positions, unit normals and CCW (outward-facing) triangles.
# --------------------------------------------------------------------------------------


def lathe_tris(sectors, bands):
    """Triangle topology for a pole-to-pole lathe mesh.

    Vertices: 0 = south pole, then (bands-1) rings of `sectors` vertices, then north pole.
    """
    tris = []
    top = 1 + (bands - 1) * sectors

    def ring(j, i):  # j in 1..bands-1
        return 1 + (j - 1) * sectors + (i % sectors)

    for i in range(sectors):
        tris.append((ring(1, i + 1), ring(1, i), 0))
    for j in range(1, bands - 1):
        for i in range(sectors):
            a = ring(j, i)
            b = ring(j, i + 1)
            c = ring(j + 1, i + 1)
            d = ring(j + 1, i)
            tris.append((a, b, c))
            tris.append((a, c, d))
    for i in range(sectors):
        tris.append((ring(bands - 1, i), ring(bands - 1, i + 1), top))
    return tris


def ellipsoid(center, radii, sectors, rings, rotz=0.0):
    """Smooth subdivided ellipsoid (optionally rotated about Z around its own centre)."""
    cx, cy, cz = center
    rx, ry, rz = radii
    cr, sr = math.cos(rotz), math.sin(rotz)
    verts, norms = [], []

    def put(lx, ly, lz, nx, ny, nz):
        if rotz != 0.0:
            lx, ly = cr * lx - sr * ly, sr * lx + cr * ly
            nx, ny = cr * nx - sr * ny, sr * nx + cr * ny
        verts.append((cx + lx, cy + ly, cz + lz))
        norms.append((nx, ny, nz))

    put(0.0, -ry, 0.0, 0.0, -1.0, 0.0)  # south pole
    for j in range(1, rings):
        phi = -0.5 * math.pi + math.pi * j / rings
        cp, sp = math.cos(phi), math.sin(phi)
        for i in range(sectors):
            th = 2.0 * math.pi * i / sectors
            st, ct = math.sin(th), math.cos(th)
            nx, ny, nz = cp * st / rx, sp / ry, cp * ct / rz
            ln = math.sqrt(nx * nx + ny * ny + nz * nz)
            put(rx * cp * st, ry * sp, rz * cp * ct, nx / ln, ny / ln, nz / ln)
    put(0.0, ry, 0.0, 0.0, 1.0, 0.0)  # north pole
    return verts, norms, lathe_tris(sectors, rings)


def rounded_cone(c1, r1, c2, r2, sectors=20, cap_rings=4, lat_rings=4):
    """Tapered capsule: convex hull of sphere(c1, r1) and sphere(c2, r2).

    Single smooth surface of revolution: spherical cap -> straight cone -> rounded tip.
    """
    wx, wy, wz = c2[0] - c1[0], c2[1] - c1[1], c2[2] - c1[2]
    d = math.sqrt(wx * wx + wy * wy + wz * wz)
    wx, wy, wz = wx / d, wy / d, wz / d
    # orthonormal radial frame (e1, e2) with e1 x e2 = w
    hx, hy, hz = (0.0, 1.0, 0.0) if abs(wy) < 0.9 else (1.0, 0.0, 0.0)
    dot = hx * wx + hy * wy + hz * wz
    e1x, e1y, e1z = hx - wx * dot, hy - wy * dot, hz - wz * dot
    ln = math.sqrt(e1x * e1x + e1y * e1y + e1z * e1z)
    e1x, e1y, e1z = e1x / ln, e1y / ln, e1z / ln
    e2x = wy * e1z - wz * e1y
    e2y = wz * e1x - wx * e1z
    e2z = wx * e1y - wy * e1x

    cosa = max(-1.0, min(1.0, (r1 - r2) / d))
    alpha = math.acos(cosa)
    a1, rho1 = r1 * cosa, r1 * math.sin(alpha)
    a2, rho2 = d + r2 * cosa, r2 * math.sin(alpha)
    lat_len = math.hypot(a2 - a1, rho2 - rho1)

    prof = [(-r1, 0.0, -1.0, 0.0)]  # (axial a, radius rho, normal axial, normal radial)
    for j in range(1, cap_rings + 1):
        psi = math.pi - (math.pi - alpha) * j / (cap_rings + 1)
        prof.append((r1 * math.cos(psi), r1 * math.sin(psi), math.cos(psi), math.sin(psi)))
    for j in range(1, lat_rings + 1):
        t = j / (lat_rings + 1)
        prof.append((a1 + (a2 - a1) * t, rho1 + (rho2 - rho1) * t, -(rho2 - rho1) / lat_len, (a2 - a1) / lat_len))
    for j in range(1, cap_rings + 1):
        psi = alpha * (1.0 - j / (cap_rings + 1))
        prof.append((d + r2 * math.cos(psi), r2 * math.sin(psi), math.cos(psi), math.sin(psi)))
    prof.append((d + r2, 0.0, 1.0, 0.0))  # rounded apex

    verts, norms = [], []
    for k, (a, rho, nax, nrad) in enumerate(prof):
        if k == 0 or k == len(prof) - 1:
            verts.append((c1[0] + wx * a, c1[1] + wy * a, c1[2] + wz * a))
            norms.append((wx * nax, wy * nax, wz * nax))
            continue
        for i in range(sectors):
            th = 2.0 * math.pi * i / sectors
            ct, st = math.cos(th), math.sin(th)
            rx_ = e1x * ct + e2x * st
            ry_ = e1y * ct + e2y * st
            rz_ = e1z * ct + e2z * st
            verts.append((c1[0] + wx * a + rx_ * rho, c1[1] + wy * a + ry_ * rho, c1[2] + wz * a + rz_ * rho))
            norms.append((wx * nax + rx_ * nrad, wy * nax + ry_ * nrad, wz * nax + rz_ * nrad))
    return verts, norms, lathe_tris(sectors, len(prof) - 1)


def ellipsoid_surface(center, radii, theta, phi):
    """Point + outward normal on an ellipsoid.  theta: longitude from +Z toward +X, phi: elevation."""
    cx, cy, cz = center
    rx, ry, rz = radii
    cp, sp = math.cos(phi), math.sin(phi)
    st, ct = math.sin(theta), math.cos(theta)
    p = (cx + rx * cp * st, cy + ry * sp, cz + rz * cp * ct)
    nx, ny, nz = cp * st / rx, sp / ry, cp * ct / rz
    ln = math.sqrt(nx * nx + ny * ny + nz * nz)
    return p, (nx / ln, ny / ln, nz / ln)


def disc_tris(sectors, rings):
    """Fan + quad rings topology for a unit disk (centre vertex 0, ring k starts at 1+(k-1)*sectors)."""
    tris = []

    def vid(k, i):
        return 1 + (k - 1) * sectors + (i % sectors)

    for i in range(sectors):
        tris.append((0, vid(1, i), vid(1, i + 1)))
    for k in range(1, rings):
        for i in range(sectors):
            a = vid(k, i)
            b = vid(k + 1, i)
            c = vid(k + 1, i + 1)
            d = vid(k, i + 1)
            tris.append((a, b, c))
            tris.append((a, c, d))
    return tris


def surface_decal(center, radii, shape_fn, rings, sectors, color_fn):
    """Conforming "sticker" decal that hugs an ellipsoid surface with a crisp outline.

    shape_fn(u, v) -> (theta, phi) maps the unit disk (u, v) to the parent's angular domain.
    rings: list of (rho_shape, offset) starting with (0.0, offset_centre); every further entry is
    one ring of `sectors` vertices at (rho_shape*cos psi, rho_shape*sin psi) lifted `offset`
    along the parent's outward normal.  The last entry is normally a "skirt" ring repeating the
    outline's rho with a negative offset so the edge dives cleanly under the parent surface.
    color_fn(rho, u, v) -> linear RGB triple (allows soft air-brushed edges via vertex colours).
    Normals are the parent's analytic normals, so a decal shades exactly like the surface it sits on.
    """
    verts, norms, cols = [], [], []

    def put(rho_s, off, u, v):
        th, ph = shape_fn(u, v)
        p, n = ellipsoid_surface(center, radii, th, ph)
        verts.append((p[0] + n[0] * off, p[1] + n[1] * off, p[2] + n[2] * off))
        norms.append(n)
        cols.append(color_fn(rho_s, u, v))

    put(0.0, rings[0][1], 0.0, 0.0)
    for k in range(1, len(rings)):
        rho_s, off = rings[k]
        for i in range(sectors):
            psi = 2.0 * math.pi * i / sectors
            u, v = rho_s * math.cos(psi), rho_s * math.sin(psi)
            put(rho_s, off(u, v) if callable(off) else off, u, v)
    return verts, norms, disc_tris(sectors, len(rings) - 1), cols


def swept_tube(centers, radii, sectors=20):
    """Smooth closed tube with a varying radius along a YZ-planar polyline (x = const).

    `centers` are evenly spaced samples of the spine, `radii` the matching radii.
    Ends are closed with a single pole vertex each placed one radius beyond the last ring.
    """
    n = len(centers)
    tangents = []
    for k in range(n):
        a = centers[max(0, k - 1)]
        b = centers[min(n - 1, k + 1)]
        dx, dy, dz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
        ln = math.sqrt(dx * dx + dy * dy + dz * dz)
        tangents.append((dx / ln, dy / ln, dz / ln))
    arc = [0.0]
    for k in range(1, n):
        dx = centers[k][0] - centers[k - 1][0]
        dy = centers[k][1] - centers[k - 1][1]
        dz = centers[k][2] - centers[k - 1][2]
        arc.append(arc[-1] + math.sqrt(dx * dx + dy * dy + dz * dz))
    slopes = []
    for k in range(n):
        k0, k1 = max(0, k - 1), min(n - 1, k + 1)
        slopes.append((radii[k1] - radii[k0]) / max(1e-9, arc[k1] - arc[k0]))

    verts, norms = [], []
    t0, r0 = tangents[0], radii[0]
    verts.append((centers[0][0] - t0[0] * r0, centers[0][1] - t0[1] * r0, centers[0][2] - t0[2] * r0))
    norms.append((-t0[0], -t0[1], -t0[2]))
    for k in range(n):
        tx, ty, tz = tangents[k]
        sk, rk = slopes[k], radii[k]
        cx, cy, cz = centers[k]
        for i in range(sectors):
            th = 2.0 * math.pi * i / sectors
            ct, st = math.cos(th), math.sin(th)
            # radial = e1 * cos + e2 * sin  with  e1 = (1, 0, 0),  e2 = T x e1 = (0, tz, -ty)
            rx_ = ct
            ry_ = tz * st
            rz_ = -ty * st
            verts.append((cx + rx_ * rk, cy + ry_ * rk, cz + rz_ * rk))
            nx, ny, nz = rx_ - tx * sk, ry_ - ty * sk, rz_ - tz * sk
            ln = math.sqrt(nx * nx + ny * ny + nz * nz)
            norms.append((nx / ln, ny / ln, nz / ln))
    tn, rn = tangents[-1], radii[-1]
    verts.append((centers[-1][0] + tn[0] * rn, centers[-1][1] + tn[1] * rn, centers[-1][2] + tn[2] * rn))
    norms.append(tn)
    return verts, norms, lathe_tris(sectors, n + 1)


def mirror_part(verts, norms, tris):
    """Mirror across the X = 0 plane (negate x, keep outward orientation by flipping winding)."""
    mv = [(-x, y, z) for (x, y, z) in verts]
    mn = [(-x, y, z) for (x, y, z) in norms]
    mt = [(a, c, b) for (a, b, c) in tris]
    return mv, mn, mt


class Builder:
    """Accumulates parts into one single BufferGeometry."""

    def __init__(self):
        self.pos = []
        self.nrm = []
        self.col = []
        self.idx = []
        self.parts = []          # (name, first_vertex, vertex_count, triangle_count)
        self.tags = {}           # tag -> list of (first_vertex, vertex_count)

    def add(self, name, part, color, tag=None):
        verts, norms, tris = part[0], part[1], part[2]
        cols = part[3] if len(part) > 3 else color
        base = len(self.pos)
        self.pos.extend(verts)
        self.nrm.extend(norms)
        if isinstance(cols, list):
            assert len(cols) == len(verts), name
            self.col.extend(cols)
        else:
            self.col.extend([cols] * len(verts))
        for a, b, c in tris:
            self.idx.append(a + base)
            self.idx.append(b + base)
            self.idx.append(c + base)
        self.parts.append((name, base, len(verts), len(tris)))
        if tag is not None:
            self.tags.setdefault(tag, []).append((base, len(verts)))


# --------------------------------------------------------------------------------------
# The Nailong character (design space == final space up to a ~0.07% normalisation scale)
# --------------------------------------------------------------------------------------

HEAD_C = (0.0, 0.72, 0.01)
HEAD_R = (0.285, 0.235, 0.25)
SNOUT_C = (0.0, 0.665, 0.185)
SNOUT_R = (0.185, 0.115, 0.135)
JAW_C = (0.0, 0.618, 0.168)
JAW_R = (0.160, 0.088, 0.128)


def build_nailong(b):
    def add(name, part, color, mirror=False, tag=None):
        b.add(name, part, color, tag=tag)
        if mirror:
            mv, mn, mt = mirror_part(part[0], part[1], part[2])
            mirrored = (mv, mn, mt, part[3]) if len(part) > 3 else (mv, mn, mt)
            b.add(name + "_L", mirrored, color, tag=tag)

    # ---------------- body ----------------
    # The tall lower-belly ellipsoid and the chest ellipsoid meet almost tangentially at the
    # shoulders, so the two union surfaces blend without a visible waist crease.
    add("body_lower", ellipsoid((0.0, 0.34, 0.0), (0.255, 0.28, 0.235), 36, 22), C_YELLOW)
    add("body_chest", ellipsoid((0.0, 0.42, 0.0), (0.225, 0.20, 0.205), 36, 22), C_YELLOW)
    add("belly", ellipsoid((0.0, 0.33, 0.105), (0.185, 0.225, 0.155), 36, 22), C_CREAM)

    # ---------------- head ----------------
    add("head", ellipsoid(HEAD_C, HEAD_R, 36, 22), C_HEAD)
    add("snout", ellipsoid(SNOUT_C, SNOUT_R, 36, 22), C_YELLOW_LT)
    add("jaw", ellipsoid(JAW_C, JAW_R, 36, 22), C_CREAM)

    # nostrils (small bumps on the muzzle)
    add("nostril", ellipsoid((0.038, 0.706, 0.303), (0.013, 0.013, 0.013), 14, 10), C_NOSTRIL, mirror=True)

    # eyes
    add("eye_white", ellipsoid((0.105, 0.770, 0.197), (0.060, 0.070, 0.042), 28, 18), C_WHITE, mirror=True)
    add("pupil", ellipsoid((0.107, 0.767, 0.229), (0.038, 0.046, 0.028), 26, 16), C_PUPIL, mirror=True)
    add("eye_glint", ellipsoid((0.094, 0.792, 0.2525), (0.014, 0.014, 0.014), 14, 10), C_WHITE, mirror=True)
    add("eye_glint_small", ellipsoid((0.123, 0.752, 0.2540), (0.007, 0.007, 0.007), 10, 8), C_WHITE, mirror=True)

    # eyebrows: little rounded pills tilted so the outer ends lift (+0.18 rad about Z on the right)
    add("brow", ellipsoid((0.105, 0.849, 0.199), (0.047, 0.0135, 0.021), 22, 10, rotz=0.18), C_BROW, mirror=True)

    # cheek blush: soft air-brushed decal conforming to the head (vertex-colour radial gradient)
    blush_th, blush_ph = 0.766, -0.128

    def blush_shape(u, v):
        return blush_th + 0.180 * u, blush_ph + 0.138 * v

    def blush_col(rho, u, v):
        return lerp3(C_HEAD, C_BLUSH, smoothstep((1.0 - rho) / 0.62))

    blush_rings = [(0.0, 0.0032)]
    for rho in (0.2, 0.4, 0.6, 0.8, 1.0):
        blush_rings.append((rho, 0.0032 * (1.0 - rho * rho) - 0.0016))
    add("blush", surface_decal(HEAD_C, HEAD_R, blush_shape, blush_rings, 28, blush_col), None, mirror=True)

    # smiling open mouth + tongue: crisp "sticker" decals conforming to the snout.
    # The dark mouth is a smile-bent ellipse (corners lifted by the quadratic shear), the pink
    # tongue is a smaller ellipse in mouth-parameter space sitting just above the mouth decal.
    mouth_phi0 = -0.43
    mouth_half = 0.22
    mouth_span = 0.50
    mouth_curve = 0.15
    MOUTH_FIFTH = 0.0058  # centre height of the mouth decal above the snout surface

    def mouth_shape(u, v):
        return mouth_span * u, mouth_phi0 + mouth_curve * (u * u) + mouth_half * v

    def mouth_lift(u, v):
        r = math.sqrt(u * u + v * v)
        return MOUTH_FIFTH * (1.0 - r) if r < 1.0 else 0.0

    mouth_rings = [(0.0, MOUTH_FIFTH)]
    for rho in (0.18, 0.36, 0.54, 0.72, 0.86):
        mouth_rings.append((rho, MOUTH_FIFTH * (1.0 - rho)))
    mouth_rings.append((0.96, 0.00023))      # outline ring, a hair proud of the snout
    mouth_rings.append((1.0, -0.0055))       # skirt ring, tucked under the snout surface
    add("mouth", surface_decal(SNOUT_C, SNOUT_R, mouth_shape, mouth_rings, 44,
                               lambda rho, u, v: C_MOUTH), C_MOUTH)

    TU_CU, TU_CV0, TU_CV = 0.56, -0.38, 0.42

    def tongue_shape(u, v):
        return mouth_shape(TU_CU * u, TU_CV0 + TU_CV * v)

    def tongue_skirt(u, v):
        return -0.0080  # buried well below both the mouth decal and the snout surface

    tongue_rings = [(0.0, mouth_lift(0.0, TU_CV0) + 0.0042)]
    for rho in (0.25, 0.5, 0.72, 0.92):
        rise = 0.0042 * (1.0 - rho * rho)

        def off(u, v, rise=rise):
            return mouth_lift(TU_CU * u, TU_CV0 + TU_CV * v) + rise

        tongue_rings.append((rho, off))
    tongue_rings.append((1.0, tongue_skirt))  # skirt ring, buried below the mouth decal
    add("tongue", surface_decal(SNOUT_C, SNOUT_R, tongue_shape, tongue_rings, 32,
                                lambda rho, u, v: C_TONGUE), C_TONGUE)

    # horns: rounded cones, root buried in the head, apex is the top of the character
    add("horn",
        rounded_cone((0.105, 0.895, 0.0), 0.044, (0.140, 0.990, -0.015), 0.010,
                     sectors=24, cap_rings=4, lat_rings=6),
        C_ORANGE, mirror=True)

    # back spikes
    for i, (root, tip) in enumerate((
            ((0.0, 0.520, -0.205), (0.0, 0.575, -0.265)),
            ((0.0, 0.400, -0.238), (0.0, 0.448, -0.295)),
            ((0.0, 0.280, -0.245), (0.0, 0.325, -0.298)))):
        add("spike_%d" % (i + 1),
            rounded_cone(root, 0.034, tip, 0.008, sectors=18, cap_rings=3, lat_rings=3), C_SPIKE)

    # arms: T-pose, horizontal along +/-X.  All arm vertices stay inside y in [0.42, 0.52].
    add("arm", ellipsoid((0.305, 0.471, 0.005), (0.108, 0.048, 0.061), 28, 16), C_YELLOW, mirror=True, tag="arm")
    add("hand", ellipsoid((0.408, 0.471, 0.008), (0.052, 0.047, 0.057), 26, 14), C_YELLOW_LT, mirror=True, tag="arm")

    # legs + feet + claws
    add("leg", ellipsoid((0.108, 0.115, 0.0), (0.088, 0.115, 0.095), 28, 16), C_YELLOW, mirror=True)
    add("foot", ellipsoid((0.115, 0.054, 0.048), (0.098, 0.054, 0.125), 32, 18), C_YELLOW_LT, mirror=True)
    for cx, cz in ((0.067, 0.155), (0.115, 0.161), (0.165, 0.155)):
        add("claw", ellipsoid((cx, 0.036, cz), (0.019, 0.019, 0.019), 14, 10), C_ORANGE, mirror=True)

    # tail: one smooth swept tube along a quadratic Bezier that curls back and up,
    # ending in a rounded orange tip ellipsoid
    tp0 = (0.0, 0.205, -0.100)
    tpc = (0.0, 0.130, -0.370)
    tp2 = (0.0, 0.368, -0.452)
    n_tail = 30
    t_centers, t_radii = [], []
    for k in range(n_tail):
        t = k / (n_tail - 1.0)
        mt = 1.0 - t
        cy = mt * mt * tp0[1] + 2.0 * mt * t * tpc[1] + t * t * tp2[1]
        cz = mt * mt * tp0[2] + 2.0 * mt * t * tpc[2] + t * t * tp2[2]
        t_centers.append((0.0, cy, cz))
        t_radii.append(0.094 + (0.035 - 0.094) * (t ** 1.15))
    add("tail", swept_tube(t_centers, t_radii, sectors=24), C_YELLOW)
    add("tail_tip", ellipsoid((0.0, 0.385, -0.465), (0.055, 0.048, 0.060), 26, 16), C_TAILTIP)


# --------------------------------------------------------------------------------------
# GLB encoding / decoding
# --------------------------------------------------------------------------------------

FLOAT = 5126
USHORT = 5123
UINT = 5125
ARRAY_BUFFER = 34962
ELEMENT_ARRAY_BUFFER = 34963


def build_glb_bytes(pos, nrm, col, idx):
    """Pack the mesh into a GLB byte string.  Returns (glb_bytes, info)."""
    pos_bytes = struct.pack("<%df" % (len(pos) * 3), *[c for v in pos for c in v])
    nrm_bytes = struct.pack("<%df" % (len(nrm) * 3), *[c for v in nrm for c in v])
    col_bytes = struct.pack("<%df" % (len(col) * 3), *[c for v in col for c in v])
    vertex_count = len(pos)
    if vertex_count < 65536:
        idx_fmt, idx_comp, idx_size = "<%dH", USHORT, 2
    else:
        idx_fmt, idx_comp, idx_size = "<%dI", UINT, 4
    idx_bytes = struct.pack(idx_fmt % len(idx), *idx)

    # exact float32 values, used for the POSITION accessor min/max
    fpos = struct.unpack("<%df" % (len(pos) * 3), pos_bytes)
    fx, fy, fz = fpos[0::3], fpos[1::3], fpos[2::3]
    pmin = [min(fx), min(fy), min(fz)]
    pmax = [max(fx), max(fy), max(fz)]

    binbuf = bytearray()
    views = []

    def add_view(data, target):
        while len(binbuf) % 4:
            binbuf.append(0)
        off = len(binbuf)
        binbuf.extend(data)
        views.append({"buffer": 0, "byteOffset": off, "byteLength": len(data), "target": target})
        return len(views) - 1

    v_pos = add_view(pos_bytes, ARRAY_BUFFER)
    v_nrm = add_view(nrm_bytes, ARRAY_BUFFER)
    v_col = add_view(col_bytes, ARRAY_BUFFER)
    v_idx = add_view(idx_bytes, ELEMENT_ARRAY_BUFFER)
    while len(binbuf) % 4:
        binbuf.append(0)

    accessors = [
        {"bufferView": v_pos, "byteOffset": 0, "componentType": FLOAT, "count": vertex_count,
         "type": "VEC3", "min": [pmin[0], pmin[1], pmin[2]], "max": [pmax[0], pmax[1], pmax[2]]},
        {"bufferView": v_nrm, "byteOffset": 0, "componentType": FLOAT, "count": vertex_count, "type": "VEC3"},
        {"bufferView": v_col, "byteOffset": 0, "componentType": FLOAT, "count": vertex_count, "type": "VEC3"},
        {"bufferView": v_idx, "byteOffset": 0, "componentType": idx_comp, "count": len(idx), "type": "SCALAR"},
    ]

    gltf = {
        "asset": {"version": "2.0", "generator": GENERATOR},
        "scene": 0,
        "scenes": [{"name": "Scene", "nodes": [0]}],
        "nodes": [{"name": "NailongRoot", "mesh": 0}],
        "meshes": [{"name": "NailongMesh", "primitives": [{
            "attributes": {"POSITION": 0, "NORMAL": 1, "COLOR_0": 2},
            "indices": 3, "material": 0, "mode": 4}]}],
        "materials": [{"name": "NailongMat", "pbrMetallicRoughness": {
            "baseColorFactor": [1.0, 1.0, 1.0, 1.0], "metallicFactor": 0.0, "roughnessFactor": 0.58}}],
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"byteLength": len(binbuf)}],
    }

    json_bytes = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    json_bytes += b" " * ((-len(json_bytes)) % 4)          # JSON chunk: 4-byte aligned, space padded
    bin_bytes = bytes(binbuf) + b"\x00" * ((-len(binbuf)) % 4)  # BIN chunk: 4-byte aligned, zero padded
    total = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)
    glb = bytearray()
    glb += struct.pack("<4sII", b"glTF", 2, total)
    glb += struct.pack("<I4s", len(json_bytes), b"JSON") + json_bytes
    glb += struct.pack("<I4s", len(bin_bytes), b"BIN\x00") + bin_bytes
    assert len(glb) == total
    info = {"vertex_count": vertex_count, "index_count": len(idx), "idx_type": idx_comp}
    return bytes(glb), info


def parse_glb(path):
    """Re-read a GLB from disk and validate its container + accessors.  Returns a stats dict."""
    with open(path, "rb") as fh:
        raw = fh.read()
    magic, version, total = struct.unpack_from("<4sII", raw, 0)
    assert magic == b"glTF", "bad magic"
    assert version == 2, "bad version"
    assert total == len(raw), "header total length %d != file size %d" % (total, len(raw))
    assert total % 4 == 0, "GLB total length must be 4-byte aligned"

    jlen, jtype = struct.unpack_from("<I4s", raw, 12)
    assert jtype == b"JSON", "chunk 0 is not JSON"
    assert jlen % 4 == 0, "JSON chunk not 4-byte aligned"
    jbytes = raw[20:20 + jlen]
    gltf = json.loads(jbytes.decode("utf-8"))
    boff = 20 + jlen
    blen, btype = struct.unpack_from("<I4s", raw, boff)
    assert btype == b"BIN\x00", "chunk 1 is not BIN"
    assert blen % 4 == 0, "BIN chunk not 4-byte aligned"
    assert boff + 8 + blen == total, "BIN chunk does not end at end of file"
    bin_data = raw[boff + 8: boff + 8 + blen]

    # --- structural contract -------------------------------------------------------
    assert len(gltf["scenes"]) == 1 and gltf["scenes"][0]["nodes"] == [0], "scene must reference node 0 only"
    assert gltf.get("scene", 0) == 0
    assert len(gltf["nodes"]) == 1 and gltf["nodes"][0]["name"] == "NailongRoot", "node contract"
    node = gltf["nodes"][0]
    for k in ("matrix", "translation", "rotation", "scale", "children"):
        assert k not in node, "NailongRoot must carry no transform / children"
    assert node["mesh"] == 0 and len(gltf["meshes"]) == 1, "exactly one mesh"
    prims = gltf["meshes"][0]["primitives"]
    assert len(prims) == 1, "exactly one primitive"
    prim = prims[0]
    assert set(prim["attributes"].keys()) == {"POSITION", "NORMAL", "COLOR_0"}, "attribute set"
    assert prim.get("material") == 0 and len(gltf["materials"]) == 1
    mat = gltf["materials"][0]["pbrMetallicRoughness"]
    assert mat["baseColorFactor"] == [1.0, 1.0, 1.0, 1.0] and mat["metallicFactor"] == 0.0
    assert abs(mat["roughnessFactor"] - 0.58) < 1e-9
    assert "baseColorTexture" not in mat and "normalTexture" not in gltf["materials"][0], "no textures"
    assert gltf["asset"]["version"] == "2.0" and gltf["asset"]["generator"] == GENERATOR

    # --- buffers / bufferViews / accessors ----------------------------------------
    buffers = gltf["buffers"]
    assert len(buffers) == 1 and "uri" not in buffers[0], "single embedded buffer expected"
    buf_len = buffers[0]["byteLength"]
    assert buf_len <= len(bin_data), "buffer byteLength exceeds BIN chunk"
    views = gltf["bufferViews"]
    view_ranges = []
    for vi, v in enumerate(views):
        assert v["buffer"] == 0
        off, ln = v["byteOffset"], v["byteLength"]
        assert off % 4 == 0, "bufferView %d byteOffset not aligned" % vi
        assert off >= 0 and ln > 0 and off + ln <= buf_len, "bufferView %d out of bounds" % vi
        view_ranges.append((off, off + ln))
    for vi in range(len(view_ranges) - 1):
        assert view_ranges[vi][1] <= view_ranges[vi + 1][0], "bufferViews %d/%d overlap" % (vi, vi + 1)

    comp_size = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
    type_ncomp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
    acc_info = []
    for ai, a in enumerate(gltf["accessors"]):
        bv = views[a["bufferView"]]
        csz = comp_size[a["componentType"]]
        ncomp = type_ncomp[a["type"]]
        stride = bv.get("byteStride", csz * ncomp)
        need = a.get("byteOffset", 0) + stride * (a["count"] - 1) + csz * ncomp
        assert need <= bv["byteLength"], "accessor %d overruns bufferView %d" % (ai, a["bufferView"])
        assert bv["byteLength"] <= buf_len
        acc_info.append((ai, a, csz, ncomp, stride))

    def read_accessor(ai):
        _, a, csz, ncomp, stride = acc_info[ai]
        bv = views[a["bufferView"]]
        start = bv["byteOffset"] + a.get("byteOffset", 0)
        fmt = {5126: "f", 5123: "H", 5125: "I"}[a["componentType"]]
        out = []
        for i in range(a["count"]):
            out.append(struct.unpack_from("<" + fmt * ncomp, bin_data, start + i * stride))
        return out

    pos = read_accessor(prim["attributes"]["POSITION"])
    nrm = read_accessor(prim["attributes"]["NORMAL"])
    col = read_accessor(prim["attributes"]["COLOR_0"])
    idx_flat = [t[0] for t in read_accessor(prim["indices"])]
    vcount = len(pos)
    icount = len(idx_flat)
    assert len(nrm) == vcount and len(col) == vcount, "attribute counts differ"
    assert icount % 3 == 0, "index count not divisible by 3"
    idx_acc = gltf["accessors"][prim["indices"]]
    expected_ct = USHORT if vcount < 65536 else UINT
    assert idx_acc["componentType"] == expected_ct, "index component type should be %d" % expected_ct
    imax = max(idx_flat)
    imin = min(idx_flat)
    assert imin >= 0 and imax < vcount, "index out of range: max %d vs %d vertices" % (imax, vcount)

    pa = gltf["accessors"][prim["attributes"]["POSITION"]]
    xs = [p[0] for p in pos]
    ys = [p[1] for p in pos]
    zs = [p[2] for p in pos]
    bbox_min = (min(xs), min(ys), min(zs))
    bbox_max = (max(xs), max(ys), max(zs))
    for k in range(3):
        assert abs(pa["min"][k] - bbox_min[k]) < 1e-6, "POSITION accessor min[%d] stale" % k
        assert abs(pa["max"][k] - bbox_max[k]) < 1e-6, "POSITION accessor max[%d] stale" % k

    # geometric sanity: unit normals, finite colours, no degenerate triangles, outward winding
    bad_normals = sum(1 for n in nrm if abs(math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2) - 1.0) > 1e-3)
    bad_colors = sum(1 for c in col if min(c) < -1e-6 or max(c) > 1.0 + 1e-6)
    min_area = float("inf")
    min_dot = 1.0
    degenerate = 0
    for t in range(0, icount, 3):
        ia, ib, ic = idx_flat[t], idx_flat[t + 1], idx_flat[t + 2]
        ax, ay, az = pos[ia]
        bx, by, bz = pos[ib]
        cx, cy, cz = pos[ic]
        ux, uy, uz = bx - ax, by - ay, bz - az
        vx, vy, vz = cx - ax, cy - ay, cz - az
        nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
        ln = math.sqrt(nx * nx + ny * ny + nz * nz)
        area = 0.5 * ln
        if area < 1e-9:
            degenerate += 1
            continue
        if area < min_area:
            min_area = area
        # face normal must agree with the average vertex normal (winding is outward, no flipped parts)
        sx = nrm[ia][0] + nrm[ib][0] + nrm[ic][0]
        sy = nrm[ia][1] + nrm[ib][1] + nrm[ic][1]
        sz = nrm[ia][2] + nrm[ib][2] + nrm[ic][2]
        sl = math.sqrt(sx * sx + sy * sy + sz * sz)
        if sl > 1e-9:
            d = (nx * sx + ny * sy + nz * sz) / (ln * sl)
            if d < min_dot:
                min_dot = d
    assert degenerate == 0, "%d degenerate triangles" % degenerate
    assert min_dot > 0.0, "winding disagrees with normals (min dot %.4f)" % min_dot

    return {
        "path": path, "size": len(raw),
        "vertex_count": vcount, "triangle_count": icount // 3, "index_count": icount,
        "idx_component": idx_acc["componentType"], "idx_max": imax,
        "bbox_min": bbox_min, "bbox_max": bbox_max,
        "json_chunk_len": jlen, "bin_chunk_len": blen,
        "bad_normals": bad_normals, "bad_colors": bad_colors,
        "min_area": min_area, "min_dot": min_dot,
        "pos": pos, "idx": idx_flat, "accessors": gltf["accessors"],
        "bufferViews": views,
    }


# --------------------------------------------------------------------------------------
# Build + verify pipeline
# --------------------------------------------------------------------------------------


def vertex_ranges_y(pos, ranges):
    lo, hi = float("inf"), float("-inf")
    for base, cnt in ranges:
        for i in range(base, base + cnt):
            y = pos[i][1]
            if y < lo:
                lo = y
            if y > hi:
                hi = y
    return lo, hi


def vertex_ranges_xz(pos, ranges):
    xlo, xhi, zlo, zhi = float("inf"), float("-inf"), float("inf"), float("-inf")
    for base, cnt in ranges:
        for i in range(base, base + cnt):
            x, _, z = pos[i]
            xlo, xhi = min(xlo, x), max(xhi, x)
            zlo, zhi = min(zlo, z), max(zhi, z)
    return xlo, xhi, zlo, zhi


def check_model(pos, idx, tags, parts):
    print("\n[check] design checks on the float32 mesh")
    xs = [p[0] for p in pos]
    ys = [p[1] for p in pos]
    zs = [p[2] for p in pos]
    min_x, max_x = min(xs), max(xs)
    min_y, max_y = min(ys), max(ys)
    min_z, max_z = min(zs), max(zs)
    print("  bbox x [%.6f, %.6f]  y [%.6f, %.6f]  z [%.6f, %.6f]" % (min_x, max_x, min_y, max_y, min_z, max_z))
    assert abs(max_y - 1.0) <= 1e-3, "maxY %.6f should be 1.0" % max_y
    assert abs(min_y) <= 1e-3, "minY %.6f should be 0.0" % min_y
    assert abs(min_x + max_x) < 1e-3, "bbox not centred in X: %.6f + %.6f" % (min_x, max_x)
    print("  height = %.6f  |minX+maxX| = %.2e  -> OK" % (max_y - min_y, abs(min_x + max_x)))

    # T-pose arm band
    aylo, ayhi = vertex_ranges_y(pos, tags["arm"])
    axlo, axhi, azlo, azhi = vertex_ranges_xz(pos, tags["arm"])
    n_arm = sum(c for _, c in tags["arm"])
    print("  arm vertices: %d   y range [%.4f, %.4f]   x range [%.4f, %.4f]   z range [%.4f, %.4f]"
          % (n_arm, aylo, ayhi, axlo, axhi, azlo, azhi))
    assert aylo >= ARM_Y_BAND[0], "arm vertex below y=0.42 (%.4f)" % aylo
    assert ayhi <= ARM_Y_BAND[1], "arm vertex above y=0.52 (%.4f)" % ayhi
    assert axlo <= -0.44 and axhi >= 0.44, "arms must reach |x| >= 0.44"
    assert abs(axlo + axhi) < 1e-6, "arms not symmetric"
    print("  arm band y in [0.42, 0.52] -> OK")

    # feet on the ground / Z layout
    foot_names = ("foot", "foot_L")
    foot_ranges = [(base, cnt) for (nm, base, cnt, _) in parts if nm in foot_names]
    foot_ranges += [(base, cnt) for (nm, base, cnt, _) in parts if nm in ("claw", "claw_L")]
    fylo, fyhi = vertex_ranges_y(pos, foot_ranges)
    fxlo, fxhi, fzlo, fzhi = vertex_ranges_xz(pos, foot_ranges)
    print("  feet+claws: y [%.4f, %.4f]  z [%.4f, %.4f]" % (fylo, fyhi, fzlo, fzhi))
    assert abs(fylo - min_y) < 1e-6, "feet must define the lowest point"
    assert fzhi > 0.03, "toes must stick out toward +Z"
    assert min_z < -0.35, "tail must extend toward -Z"

    # smooth normals / colours were validated on re-read; re-check vertex budget here
    assert len(pos) < 30000, "vertex budget exceeded: %d" % len(pos)


def print_report(st, title):
    print("\n==== %s ====" % title)
    print("  file            : %s" % st["path"])
    print("  file size       : %d bytes (%.1f KB)" % (st["size"], st["size"] / 1024.0))
    print("  vertices        : %d" % st["vertex_count"])
    print("  triangles       : %d" % st["triangle_count"])
    print("  indices         : %d x %s (max index %d < %d vertices) -> OK"
          % (st["index_count"], "uint16" if st["idx_component"] == USHORT else "uint32",
             st["idx_max"], st["vertex_count"]))
    print("  JSON chunk      : %d bytes (4-byte aligned)" % st["json_chunk_len"])
    print("  BIN chunk       : %d bytes (4-byte aligned)" % st["bin_chunk_len"])
    bmin, bmax = st["bbox_min"], st["bbox_max"]
    print("  POSITION min    : [%.6f, %.6f, %.6f]" % bmin)
    print("  POSITION max    : [%.6f, %.6f, %.6f]" % bmax)
    print("  height (maxY-minY) = %.6f   |minX+maxX| = %.2e" % (bmax[1] - bmin[1], abs(bmin[0] + bmax[0])))
    print("  min triangle area = %.3e   winding check min(face normal . vertex normal) = %.4f (>0: no flipped faces)"
          % (st["min_area"], st["min_dot"]))
    print("  non-unit normals  = %d   out-of-range colours = %d" % (st["bad_normals"], st["bad_colors"]))
    for vi, v in enumerate(st["bufferViews"]):
        print("  bufferView %d     : byteOffset %7d  byteLength %7d  target %d  -> in bounds OK"
              % (vi, v["byteOffset"], v["byteLength"], v.get("target", 0)))
    for ai, a in enumerate(st["accessors"]):
        extra = ""
        if "min" in a:
            extra = "  min=%s max=%s" % (["%.6f" % x for x in a["min"]], ["%.6f" % x for x in a["max"]])
        print("  accessor %d       : view %d  type=%s  componentType=%d  count=%d%s  -> in bounds OK"
              % (ai, a["bufferView"], a["type"], a["componentType"], a["count"], extra))
    assert abs((bmax[1] - bmin[1]) - 1.0) <= 1e-3, "normalised height must be 1.00"
    assert abs(bmin[1]) <= 1e-3, "minY must be 0"
    assert abs(bmin[0] + bmax[0]) < 1e-3, "bbox x centre must be 0"
    assert st["bad_normals"] == 0 and st["bad_colors"] == 0
    assert st["size"] > 200 * 1024, "GLB smaller than 200 KB"


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def build(out_path):
    b = Builder()
    build_nailong(b)
    pos = b.pos
    nrm = b.nrm
    col = b.col
    idx = b.idx

    # --- global normalisation: height -> 1.00, minY -> 0, x centred.  Z is NOT touched. ---
    xs = [p[0] for p in pos]
    ys = [p[1] for p in pos]
    pre_min_y, pre_max_y = min(ys), max(ys)
    pre_cx = 0.5 * (min(xs) + max(xs))
    scale = 1.0 / (pre_max_y - pre_min_y)
    pos = [((x - pre_cx) * scale, (y - pre_min_y) * scale, z) for (x, y, z) in pos]
    print("[build] raw parts: %d, raw vertices: %d, raw triangles: %d" % (len(b.parts), len(pos), len(idx) // 3))
    print("[build] normalise: pre minY=%.6f maxY=%.6f scale=%.6f tx=%.2e ty=%.6f (z untouched)"
          % (pre_min_y, pre_max_y, scale, -pre_cx, -pre_min_y))

    # --- re-normalise normals to be safe -------------------------------------------------
    nnrm = []
    for nx, ny, nz in nrm:
        ln = math.sqrt(nx * nx + ny * ny + nz * nz)
        nnrm.append((nx / ln, ny / ln, nz / ln))
    nrm = nnrm

    glb, info = build_glb_bytes(pos, nrm, col, idx)
    out_dir = os.path.dirname(os.path.abspath(out_path))
    if not os.path.isdir(out_dir):
        os.makedirs(out_dir)
    with open(out_path, "wb") as fh:
        fh.write(glb)
    print("[build] wrote %s (%d bytes)" % (out_path, len(glb)))

    st = parse_glb(out_path)
    print_report(st, "GLB self-check after re-reading the file")
    check_model(st["pos"], st["idx"], b.tags, b.parts)

    # per-part summary (compact)
    print("\n[parts] name: vertices / triangles")
    line = []
    for name, base, vc, tc in b.parts:
        line.append("%s:%d/%d" % (name, vc, tc))
        if len(line) == 6:
            print("  " + "  ".join(line))
            line = []
    if line:
        print("  " + "  ".join(line))
    total_v = sum(p[2] for p in b.parts)
    total_t = sum(p[3] for p in b.parts)
    assert total_v == st["vertex_count"] and total_t == st["triangle_count"]
    return st


def mirror_outputs(out_path, script_path):
    if not MIRROR_ENABLED:
        print("[mirror] skipped (script is not running from sky-hop-3d/tools)")
        return
    if os.path.abspath(out_path) != os.path.abspath(DEFAULT_OUT):
        print("[mirror] skipped (custom --out path)")
        return
    os.makedirs(os.path.dirname(MIRROR_GLB), exist_ok=True)
    os.makedirs(os.path.dirname(MIRROR_SCRIPT), exist_ok=True)
    shutil.copyfile(out_path, MIRROR_GLB)
    if os.path.abspath(script_path) != os.path.abspath(MIRROR_SCRIPT):
        shutil.copyfile(script_path, MIRROR_SCRIPT)
    print("\n[mirror] copied GLB  -> %s (%d bytes, sha256 %s)" % (MIRROR_GLB, os.path.getsize(MIRROR_GLB), sha256(MIRROR_GLB)[:16]))
    print("[mirror] copied tool -> %s (%d bytes)" % (MIRROR_SCRIPT, os.path.getsize(MIRROR_SCRIPT)))
    assert sha256(out_path) == sha256(MIRROR_GLB), "mirrored GLB differs"
    assert os.path.getsize(MIRROR_GLB) > 200 * 1024
    st2 = parse_glb(MIRROR_GLB)
    print("[mirror] re-parsed mirrored GLB: %d vertices, %d triangles, %d bytes -> OK"
          % (st2["vertex_count"], st2["triangle_count"], st2["size"]))


def main(argv=None):
    ap = argparse.ArgumentParser(description="Build the Nailong GLB character (stdlib only).")
    ap.add_argument("--out", default=DEFAULT_OUT, help="output .glb path")
    ap.add_argument("--verify-only", action="store_true", help="only re-read and validate the default output")
    ap.add_argument("--no-mirror", action="store_true", help="do not copy into _push2")
    args = ap.parse_args(argv)

    if args.verify_only:
        st = parse_glb(args.out)
        print_report(st, "verify-only")
        return 0

    st = build(args.out)
    if not args.no_mirror:
        mirror_outputs(args.out, os.path.abspath(__file__))
    print("\nDONE: %s | %d vertices | %d triangles | %d bytes | bbox min=(%.4f, %.4f, %.4f) max=(%.4f, %.4f, %.4f)"
          % (args.out, st["vertex_count"], st["triangle_count"], st["size"],
             st["bbox_min"][0], st["bbox_min"][1], st["bbox_min"][2],
             st["bbox_max"][0], st["bbox_max"][1], st["bbox_max"][2]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
