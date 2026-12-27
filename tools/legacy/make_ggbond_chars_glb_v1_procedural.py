#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
make_ggbond_chars_glb.py
========================
High-detail, reference-accurate procedural build of three playable 《猪猪侠》 characters
for the three.js game 《拾星跃迁》:

  * chaorenqiang.glb  (超人强: blue hero suit, gold stripes, orange-gold flame hair, blue mask)
  * bobi.glb          (波比: huge pink head, navy-brown knit beanie, thick black square glasses,
                       blue tee + brown overalls with yellow buttons, brown shoes)
  * zhuzhuxia.glb     (猪猪侠: red hooded onesie, twin yellow forehead visors, yellow cuffs,
                       gold GG belly badge, red boots)

Pure Python 3 standard library only (reuses the local `make_nailong_glb.py` geometry helpers;
no numpy / no third-party packages).  Every output obeys the exact auto-skinning contract:
  * 1 scene -> 1 node("NailongRoot", identity) -> 1 mesh -> 1 primitive
  * POSITION / NORMAL / COLOR_0 as float32 vec3 (COLOR_0 in linear RGB), uint16 indices
  * PBR metallicRoughness, baseColorFactor [1,1,1,1], metallic 0.0, roughness 0.55, no textures
  * Y up, faces +Z, exact X mirror symmetry, feet at y=0, total height exactly 1.00
  * T-pose: all arm vertices inside y in [0.42, 0.52] (arm centre 0.470, radius 0.034)
  * 28,000 - 55,000 vertices per character

Usage:
    python make_ggbond_chars_glb.py                 # build 3 GLBs + self-check + mirror to _push2
    python make_ggbond_chars_glb.py --out-dir DIR   # custom output dir (no mirroring)
    python make_ggbond_chars_glb.py --verify-only   # only re-read & verify the 3 default GLBs
"""

import argparse
import hashlib
import json
import math
import os
import shutil
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import make_nailong_glb as M  # shared geometry primitives + Builder (no code modified there)

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(HERE)


def _resolve_chars_dir():
    cands = [
        os.path.join(PROJECT_DIR, "assets", "characters"),
        os.path.join(PROJECT_DIR, "game", "assets", "characters"),
    ]
    for c in cands:
        if os.path.isdir(c):
            return c
    return cands[0]


DEFAULT_CHARS_DIR = _resolve_chars_dir()
WORKSPACE_DIR = os.path.dirname(PROJECT_DIR)
MIRROR_CHARS_DIR = os.path.join(WORKSPACE_DIR, "_push2", "game", "assets", "characters")
MIRROR_TOOLS_DIR = os.path.join(WORKSPACE_DIR, "_push2", "tools")
MIRROR_ENABLED = os.path.basename(PROJECT_DIR) == "sky-hop-3d"

GENERATOR = "sky-hop ggbond builder"
ROUGHNESS = 0.55
ARM_Y_BAND = (0.42, 0.52)
ARM_CENTER = 0.470
ARM_RADIUS = 0.034          # 0.068-tall arm cross-section inside the 0.070 runtime allowance
FLOAT, USHORT, UINT = 5126, 5123, 5125
ARRAY_BUFFER, ELEMENT_ARRAY_BUFFER = 34962, 34963

CHAR_NAMES = ("chaorenqiang", "bobi", "zhuzhuxia")

hexlin = M.hexlin
lerp3 = M.lerp3
smoothstep = M.smoothstep
ell = M.ellipsoid
rc = M.rounded_cone
ellipsoid_surface = M.ellipsoid_surface
lathe_tris = M.lathe_tris
disc_tris = M.disc_tris


# --------------------------------------------------------------------------------------
# Vector helpers + custom high-detail geometry primitives
# --------------------------------------------------------------------------------------

def add(a, b): return (a[0] + b[0], a[1] + b[1], a[2] + b[2])
def sub(a, b): return (a[0] - b[0], a[1] - b[1], a[2] - b[2])
def mul(a, s): return (a[0] * s, a[1] * s, a[2] * s)
def dot(a, b): return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
def cross(a, b): return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
def norm(a):
    l = math.sqrt(dot(a, a))
    return (a[0] / l, a[1] / l, a[2] / l) if l > 1e-12 else (0.0, 0.0, 1.0)
def dist(a, b): return math.sqrt(dot(sub(a, b), sub(a, b)))


def rot_axis(v, a, b):
    """Rotate vector v by the minimal rotation carrying unit vector a onto unit vector b."""
    ax = cross(a, b)
    s = math.sqrt(dot(ax, ax))
    c = max(-1.0, min(1.0, dot(a, b)))
    if s < 1e-9:
        return v if c > 0.0 else mul(v, -1.0)
    k = mul(ax, 1.0 / s)
    ang = math.atan2(s, c)
    ca, sa = math.cos(ang), math.sin(ang)
    return add(add(mul(v, ca), mul(cross(k, v), sa)), mul(k, dot(k, v) * (1.0 - ca)))


def ensure_outward(verts, norms, tris):
    """Flip triangle winding if the average face normal opposes the vertex normals."""
    acc = 0.0
    step = max(1, len(tris) // 240)
    for a, b, c in tris[::step]:
        ax, ay, az = verts[a]
        ux, uy, uz = verts[b][0] - ax, verts[b][1] - ay, verts[b][2] - az
        vx, vy, vz = verts[c][0] - ax, verts[c][1] - ay, verts[c][2] - az
        fn = (uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
        vn = add(add(norms[a], norms[b]), norms[c])
        acc += dot(fn, vn)
    flat = []
    if acc < 0.0:
        for (a, b, c) in tris:
            flat.append(a); flat.append(c); flat.append(b)
    else:
        for (a, b, c) in tris:
            flat.append(a); flat.append(b); flat.append(c)
    return verts, norms, flat


def scale_geom(geom, sx, sy, sz, center=(0.0, 0.0, 0.0)):
    """Non-uniformly scale geometry around `center`, correcting normals with inverse transpose."""
    verts, norms, tris = geom[0], geom[1], geom[2]
    cx, cy, cz = center
    pv = [(cx + (x - cx) * sx, cy + (y - cy) * sy, cz + (z - cz) * sz) for (x, y, z) in verts]
    pn = []
    for nx, ny, nz in norms:
        ax, ay, az = nx / sx, ny / sy, nz / sz
        l = math.sqrt(ax * ax + ay * ay + az * az)
        pn.append((ax / l, ay / l, az / l) if l > 1e-12 else (nx, ny, nz))
    out = (pv, pn, tris)
    if len(geom) > 3:
        out += (geom[3],)
    return out


def superell(center, radii, n=3.6, sectors=40, rings=26, rotz=0.0):
    """Smooth superellipsoid |x/rx|^n + |y/ry|^n + |z/rz|^n = 1 (rounded square look)."""
    cx, cy, cz = center
    rx, ry, rz = radii
    cr, sr = math.cos(rotz), math.sin(rotz)
    verts, norms = [], []

    def put(dx, dy, dz):
        f = (abs(dx) ** n + abs(dy) ** n + abs(dz) ** n) ** (-1.0 / n)
        lx, ly, lz = rx * dx * f, ry * dy * f, rz * dz * f
        gx = math.copysign(abs(lx / rx) ** (n - 1.0), lx) / rx if lx != 0.0 else 0.0
        gy = math.copysign(abs(ly / ry) ** (n - 1.0), ly) / ry if ly != 0.0 else 0.0
        gz = math.copysign(abs(lz / rz) ** (n - 1.0), lz) / rz if lz != 0.0 else 0.0
        gl = math.sqrt(gx * gx + gy * gy + gz * gz)
        if gl < 1e-12:
            gx, gy, gz, gl = 0.0, 0.0, 1.0, 1.0
        nx, ny, nz = gx / gl, gy / gl, gz / gl
        if rotz != 0.0:
            lx, ly = cr * lx - sr * ly, sr * lx + cr * ly
            nx, ny = cr * nx - sr * ny, sr * nx + cr * ny
        verts.append((cx + lx, cy + ly, cz + lz))
        norms.append((nx, ny, nz))

    put(0.0, -1.0, 0.0)
    for j in range(1, rings):
        phi = -0.5 * math.pi + math.pi * j / rings
        cp, sp = math.cos(phi), math.sin(phi)
        for i in range(sectors):
            th = 2.0 * math.pi * i / sectors
            put(cp * math.sin(th), sp, cp * math.cos(th))
    put(0.0, 1.0, 0.0)
    return ensure_outward(verts, norms, lathe_tris(sectors, rings))


def tube3d(points, radii, sectors=16, round_caps=True):
    """Smooth 3D swept tube with parallel-transport frame and rounded end caps."""
    n = len(points)
    assert n >= 2 and len(radii) == n
    tangents = []
    for k in range(n):
        a = points[max(0, k - 1)]
        b = points[min(n - 1, k + 1)]
        tangents.append(norm(sub(b, a)))
    arc = [0.0]
    for k in range(1, n):
        arc.append(arc[-1] + dist(points[k], points[k - 1]))
    slopes = []
    for k in range(n):
        k0, k1 = max(0, k - 1), min(n - 1, k + 1)
        slopes.append((radii[k1] - radii[k0]) / max(1e-9, arc[k1] - arc[k0]))

    t0 = tangents[0]
    ref = (0.0, 0.0, 1.0) if abs(t0[2]) < 0.9 else (0.0, 1.0, 0.0)
    e1 = norm(cross(ref, t0))
    e2 = norm(cross(t0, e1))
    e1_0, e2_0 = e1, e2
    verts, norms = [], []
    for k in range(n):
        if k > 0:
            e1 = norm(rot_axis(e1, tangents[k - 1], tangents[k]))
            e1 = norm(sub(e1, mul(tangents[k], dot(e1, tangents[k]))))
            e2 = norm(cross(tangents[k], e1))
        t, r, sk, p = tangents[k], radii[k], slopes[k], points[k]
        for i in range(sectors):
            th = 2.0 * math.pi * i / sectors
            rad = add(mul(e1, math.cos(th)), mul(e2, math.sin(th)))
            verts.append(add(p, mul(rad, r)))
            nn = sub(rad, mul(t, sk))
            norms.append(norm(nn))

    if round_caps:
        cap_rings = []
        for sign, k, t, r in ((-1, 0, tangents[0], radii[0]), (1, n - 1, tangents[-1], radii[-1])):
            for j in range(1, 4):
                psi = 0.5 * math.pi * j / 4.0
                rr = r * math.cos(psi)
                off = sign * r * math.sin(psi)
                c = add(points[k], mul(t, off))
                cap_rings.append((c, t, rr, sign, psi))
        start_rings = list(reversed(cap_rings[:3]))
        end_rings = cap_rings[3:]
        all_rings = []
        # start cap rings reuse the first ring's frame (e1,e2)
        for (c, t, rr, sign, psi) in start_rings:
            for i in range(sectors):
                th = 2.0 * math.pi * i / sectors
                rad = add(mul(e1_0, math.cos(th)), mul(e2_0, math.sin(th)))
                all_rings.append((add(c, mul(rad, rr)), norm(add(mul(rad, math.cos(psi)), mul(t, sign * math.sin(psi))))))
        for k in range(n):
            for i in range(sectors):
                all_rings.append((verts[k * sectors + i], norms[k * sectors + i]))
        # end cap rings reuse the transported frame of the final ring
        tf = tangents[-1]
        ef1, ef2 = e1, e2
        for (c, t, rr, sign, psi) in end_rings:
            for i in range(sectors):
                th = 2.0 * math.pi * i / sectors
                rad = add(mul(ef1, math.cos(th)), mul(ef2, math.sin(th)))
                all_rings.append((add(c, mul(rad, rr)), norm(add(mul(rad, math.cos(psi)), mul(t, sign * math.sin(psi))))))
        pv = [sub(points[0], mul(tangents[0], radii[0]))] + [p for p, _ in all_rings] + [add(points[-1], mul(tf, radii[-1]))]
        pn = [mul(tangents[0], -1.0)] + [nn for _, nn in all_rings] + [tf]
        tris = lathe_tris(sectors, len(all_rings) // sectors + 1)
        return ensure_outward(pv, pn, tris)

    pv = [sub(points[0], mul(tangents[0], radii[0]))] + verts + [add(points[-1], mul(tangents[-1], radii[-1]))]
    pn = [mul(tangents[0], -1.0)] + norms + [tangents[-1]]
    return ensure_outward(pv, pn, lathe_tris(sectors, n + 1))


def bezier_tube(p0, pc, p2, r0, r1, stations=16, sectors=16, r_mid=None):
    """Quadratic Bezier tapered tube with rounded caps (flame hair, straps, brows, etc.)."""
    pts, rads = [], []
    for k in range(stations):
        t = k / (stations - 1)
        u = 1.0 - t
        p = add(add(mul(p0, u * u), mul(pc, 2.0 * u * t)), mul(p2, t * t))
        if r_mid is None:
            r = r0 + (r1 - r0) * t
        else:
            r = r0 * u * u + 2.0 * r_mid * u * t + r1 * t * t
        pts.append(p)
        rads.append(max(0.004, r))
    return tube3d(pts, rads, sectors=sectors)


def tube_gradient(geom, color_base, color_tip):
    """Attach a smooth base->tip linear colour gradient along a tube's vertex order."""
    verts, norms, tris = geom[0], geom[1], geom[2]
    n = len(verts)
    cols = [lerp3(color_base, color_tip, smoothstep(i / max(1, n - 1))) for i in range(n)]
    return (verts, norms, tris, cols)


def ring_y(cx, cy, cz, rx, rz, tube_r, sectors=56, tube=10):
    """Smooth horizontal elliptical torus (Y axis) for beanie ribs, collars and belts."""
    return _elliptical_torus(cx, cy, cz, rx, rz, tube_r, sectors, tube, axis="y")


def ring_x(cx, cy, cz, ry, rz, tube_r, sectors=40, tube=10):
    """Smooth elliptical torus around the X axis for wrist cuffs and arm bands."""
    return _elliptical_torus(cx, cy, cz, ry, rz, tube_r, sectors, tube, axis="x")


def _elliptical_torus(cx, cy, cz, r1, r2, tube_r, sectors, tube, axis):
    assert min(r1, r2) > tube_r * 1.1, "torus minor radius must be smaller than major radius"
    verts, norms = [], []
    for i in range(sectors):
        th = 2.0 * math.pi * i / sectors
        ct, st = math.cos(th), math.sin(th)
        if axis == "y":
            nout = norm((ct / r1, 0.0, st / r2))
            c = (cx + r1 * ct, cy, cz + r2 * st)
            ax = (0.0, 1.0, 0.0)
        else:
            nout = norm((0.0, ct / r1, st / r2))
            c = (cx, cy + r1 * ct, cz + r2 * st)
            ax = (1.0, 0.0, 0.0)
        for j in range(tube):
            ph = 2.0 * math.pi * j / tube
            cp, sp = math.cos(ph), math.sin(ph)
            n = norm(add(mul(nout, cp), mul(ax, sp)))
            verts.append(add(c, mul(n, tube_r)))
            norms.append(n)
    tris = []
    for i in range(sectors):
        i1 = (i + 1) % sectors
        for j in range(tube):
            j1 = (j + 1) % tube
            a, b = i * tube + j, i1 * tube + j
            c, d = i1 * tube + j1, i * tube + j1
            tris.append((a, b, c))
            tris.append((a, c, d))
    return ensure_outward(verts, norms, tris)


def rounded_rect_path(cx, cy, hw, hh, cr, per_corner=8):
    """CCW rounded-rectangle polyline in the XY plane."""
    cr = min(cr, hw * 0.9, hh * 0.9)
    corners = [
        (cx + hw - cr, cy + hh - cr, 0.0),
        (cx - hw + cr, cy + hh - cr, 0.5 * math.pi),
        (cx - hw + cr, cy - hh + cr, math.pi),
        (cx + hw - cr, cy - hh + cr, 1.5 * math.pi),
    ]
    pts = []
    for (ox, oy, a0) in corners:
        for k in range(per_corner + 1):
            a = a0 + 0.5 * math.pi * k / per_corner
            pts.append((ox + cr * math.cos(a), oy + cr * math.sin(a)))
    return pts


def loop_tube_xy(points, z_of_xy, tube_r, tube_sectors=12):
    """Closed swept tube along a CCW XY path; z_of_xy(x,y) lets frames hug a curved face."""
    n = len(points)
    verts, norms = [], []
    for i in range(n):
        px, py = points[i]
        qx, qy = points[(i + 1) % n]
        rx, ry = points[(i - 1) % n]
        tx, ty = qx - rx, qy - ry
        tl = math.hypot(tx, ty)
        tx, ty = tx / tl, ty / tl
        nout = norm((ty, -tx, 0.0))  # outward for CCW path
        p = (px, py, z_of_xy(px, py))
        for j in range(tube_sectors):
            ph = 2.0 * math.pi * j / tube_sectors
            nn = norm(add(mul(nout, math.cos(ph)), (0.0, 0.0, math.sin(ph))))
            verts.append(add(p, mul(nn, tube_r)))
            norms.append(nn)
    tris = []
    for i in range(n):
        i1 = (i + 1) % n
        for j in range(tube_sectors):
            j1 = (j + 1) % tube_sectors
            a, b = i * tube_sectors + j, i1 * tube_sectors + j
            c, d = i1 * tube_sectors + j1, i * tube_sectors + j1
            tris.append((a, b, c))
            tris.append((a, c, d))
    return ensure_outward(verts, norms, tris)


def disc_xy(center, rx, ry, sectors=36, rings=4, dome=0.0, rotz=0.0):
    """Smooth domed oval disc facing +Z (badges, buttons, irises, pupils, highlights)."""
    cx, cy, cz = center
    cr, sr = math.cos(rotz), math.sin(rotz)
    verts, norms = [], []
    verts.append((cx, cy, cz + dome))
    norms.append((0.0, 0.0, 1.0))
    for k in range(1, rings + 1):
        rho = k / rings
        for i in range(sectors):
            th = 2.0 * math.pi * i / sectors
            lx, ly = rx * rho * math.cos(th), ry * rho * math.sin(th)
            lz = dome * (1.0 - rho * rho)
            vx, vy = cr * lx - sr * ly, sr * lx + cr * ly
            gx = 2.0 * dome * lx / (rx * rx)
            gy = 2.0 * dome * ly / (ry * ry)
            nx, ny = cr * gx - sr * gy, sr * gx + cr * gy
            nn = norm((nx, ny, 1.0))
            verts.append((cx + vx, cy + vy, cz + lz))
            norms.append(nn)
    return ensure_outward(verts, norms, disc_tris(sectors, rings))


def oval_decal(head_c, head_r, theta0, phi0, dtheta, dphi,
               offset=0.008, sectors=28, rings=4, color_fn=None, skirt=True, taper=1.0,
               taper_rim=True):
    """Conforming oval sticker on an ellipsoid (eyes, patches, nostrils, blush)."""
    def shape_fn(u, v):
        vv = v * (1.0 - taper * 0.35 * u * u)
        return (theta0 + dtheta * u, phi0 + dphi * vv)

    ring_list = [(0.0, offset)]
    for k in range(1, rings + 1):
        rho = k / rings
        # taper the sticker's rim smoothly onto the parent surface (no vertical skirt wall)
        off = 0.0012 + (offset - 0.0012) * (1.0 - rho * rho) if taper_rim else offset
        ring_list.append((rho, off))
    if color_fn is None:
        return M.surface_decal(head_c, head_r, shape_fn, ring_list, sectors, lambda rho, u, v: (0.5, 0.5, 0.5))
    return M.surface_decal(head_c, head_r, shape_fn, ring_list, sectors, color_fn)


def band_decal(head_c, head_r, theta_lo, theta_hi, phi_lo_fn, phi_hi_fn,
               n_th=64, n_ph=12, offset=0.008, color_fn=None, skirt=True):
    """Conforming band with arbitrary upper/lower edges (hero mask, big grin, visor)."""
    verts, norms, cols = [], [], []

    def grid_point(i, j):
        u = i / n_th
        v = j / n_ph
        th = theta_lo + (theta_hi - theta_lo) * u
        plo, phi = phi_lo_fn(th, u), phi_hi_fn(th, u)
        ph = plo + (phi - plo) * v
        p, n = ellipsoid_surface(head_c, head_r, th, ph)
        # smooth rim taper so the decal lies flush against the parent ellipsoid
        edge = min(1.0, 4.0 * v * (1.0 - v)) * min(1.0, 4.0 * u * (1.0 - u))
        off = 0.0012 + (offset - 0.0012) * (edge ** 0.35)
        return add(p, mul(n, off)), n, (u, v, th, ph)

    for i in range(n_th + 1):
        for j in range(n_ph + 1):
            p, n, uvth = grid_point(i, j)
            verts.append(p)
            norms.append(n)
            cols.append(color_fn(*uvth) if color_fn else (0.5, 0.5, 0.5))

    stride = n_ph + 1
    tris = []
    for i in range(n_th):
        for j in range(n_ph):
            a = i * stride + j
            b = (i + 1) * stride + j
            c = (i + 1) * stride + j + 1
            d = i * stride + j + 1
            tris.append((a, b, c))
            tris.append((a, c, d))

    return ensure_outward(verts, norms, tris), cols


# --------------------------------------------------------------------------------------
# Palettes (sRGB hex -> linear float RGB, converted by M.hexlin)
# --------------------------------------------------------------------------------------

CQ_PAL = {
    "skin":      "#F4BEA3",
    "skin_shade": "#E49B84",
    "ear_in":    "#E88B8A",
    "snout":     "#F3A49C",
    "nostril":   "#6A2E2E",
    "blush":     "#EC8378",
    "blue":      "#1247B8",
    "blue_hi":   "#1E62DB",
    "blue_dark": "#0B318A",
    "mask":      "#1654D2",
    "mask_hi":   "#2B7AEC",
    "gold":      "#F5C12A",
    "gold_lt":   "#FFDC5C",
    "gold_dk":   "#C98A12",
    "hair_base": "#D77A16",
    "hair_tip":  "#F7B62B",
    "white":     "#FFFFFF",
    "pupil":     "#2B1A13",
    "mouth":     "#6C1E24",
    "tongue":    "#E66870",
    "silver":    "#D7E1EC",
    "red":       "#E03A2E",
}

BOBI_PAL = {
    "skin":      "#F3B79A",
    "skin_shade": "#E08E7C",
    "ear_in":    "#E78B88",
    "snout":     "#F2A39B",
    "nostril":   "#5C2A28",
    "blush":     "#EC8178",
    "beanie":    "#2F3B58",
    "beanie_hi": "#394769",
    "beanie_dk": "#242E47",
    "hair":      "#2A2220",
    "frame":     "#1E1917",
    "lens":      "#F2C6C2",
    "white":     "#FFFFFF",
    "iris":      "#432418",
    "pupil":     "#130B09",
    "brow":      "#241C19",
    "shirt":     "#2F5BA0",
    "shirt_dk":  "#23477F",
    "overall":   "#6B442E",
    "overall_dk":"#4F3120",
    "stitch":    "#3E2617",
    "button":    "#E4C24A",
    "shoe":      "#4A3338",
    "shoe_hi":   "#63464C",
    "mouth":     "#6D2220",
    "tongue":    "#E86E74",
}

ZX_PAL = {
    "skin":      "#F5BA9E",
    "skin_shade": "#E39880",
    "ear_in":    "#EB9690",
    "snout":     "#F3A199",
    "nostril":   "#6A2C2E",
    "blush":     "#EF847A",
    "red":       "#D92525",
    "red_hi":    "#EB3A32",
    "red_dk":    "#A8161E",
    "gold":      "#F6C526",
    "gold_dk":   "#D69514",
    "white":     "#FFFFFF",
    "pupil":     "#2B1A14",
    "brow":      "#4A2B22",
    "mouth":     "#6E1F22",
    "tongue":    "#E8666E",
    "stitch":    "#8E1418",
}


class CharBuilder(M.Builder):
    def __init__(self, palette):
        super().__init__()
        self.palette = {k: hexlin(v) for k, v in palette.items()}
        self.color_count = {k: 0 for k in self.palette}

    def part(self, name, geom, color, mirror=False, tag=None):
        """`color`: palette key or linear RGB tuple."""
        lin = self.palette[color] if isinstance(color, str) else color
        tris = geom[2]
        if tris and isinstance(tris[0], int):
            tris = [(tris[k], tris[k + 1], tris[k + 2]) for k in range(0, len(tris), 3)]
        g = (geom[0], geom[1], tris, geom[3]) if len(geom) > 3 else (geom[0], geom[1], tris)
        self.add(name, g, lin, tag=tag)
        if isinstance(color, str):
            self.color_count[color] += len(geom[0])
        if mirror:
            mv, mn, mt = M.mirror_part(geom[0], geom[1], tris)
            mirrored = (mv, mn, mt, geom[3]) if len(geom) > 3 else (mv, mn, mt)
            self.add(name + "_L", mirrored, lin, tag=tag)
            if isinstance(color, str):
                self.color_count[color] += len(mv)


def C(b, key):
    return b.palette[key]


def blush_patch(b, name, head_c, head_r, theta0, phi0, dtheta, dphi, strength=0.65):
    """Soft air-brushed cheek blush with radial gradient fading into the skin."""
    skin, blush = C(b, "skin"), C(b, "blush")
    col_fn = lambda rho, u, v: lerp3(blush, skin, smoothstep(rho * rho * strength))
    b.part(name, oval_decal(head_c, head_r, theta0, phi0, dtheta, dphi,
                            offset=0.0035, sectors=24, rings=4, color_fn=col_fn,
                            skirt=False), col_fn(0.0, 0.0, 0.0), mirror=True)


# ======================================================================================
# 超人强 chaorenqiang — official blue hero suit / gold stripes / orange-gold flame hair
# ======================================================================================

def build_chaorenqiang(ay, ary):
    b = CharBuilder(CQ_PAL)
    HEAD_C = (0.0, 0.790, 0.010)
    HEAD_R = (0.210, 0.178, 0.185)

    # ---------------- boots + legs (feet bottom = 0) ----------------
    b.part("boot_foot", ell((0.105, 0.042, 0.065), (0.073, 0.042, 0.108), 34, 22), "gold", mirror=True)
    b.part("boot_shaft", ell((0.105, 0.118, 0.005), (0.070, 0.100, 0.075), 34, 22), "gold", mirror=True)
    b.part("boot_cuff", ring_y(0.105, 0.205, 0.005, 0.070, 0.075, 0.014, 40, 10), "gold_lt", mirror=True)
    b.part("leg", ell((0.098, 0.275, 0.000), (0.072, 0.105, 0.075), 34, 22), "blue", mirror=True)
    b.part("leg_stripe", bezier_tube((0.158, 0.345, 0.010), (0.172, 0.275, 0.015), (0.158, 0.205, 0.025),
                                     0.016, 0.014, stations=14, sectors=14), "gold", mirror=True)
    b.part("thigh_knee", ell((0.098, 0.225, 0.035), (0.060, 0.055, 0.060), 24, 16), "blue_hi", mirror=True)

    # ---------------- torso / muscular blue suit ----------------
    b.part("torso_lower", superell((0.0, 0.395, -0.005), (0.168, 0.105, 0.135), n=3.0, sectors=48, rings=30), "blue")
    b.part("torso_chest", superell((0.0, 0.545, -0.005), (0.230, 0.150, 0.160), n=3.2, sectors=48, rings=30), "blue")
    b.part("pectoral", ell((0.100, 0.575, 0.118), (0.095, 0.075, 0.065), 32, 20), "blue_hi", mirror=True)
    b.part("abdomen", ell((0.0, 0.450, 0.085), (0.130, 0.085, 0.080), 32, 20), "blue_hi")
    b.part("collar", ring_y(0.0, 0.668, -0.010, 0.100, 0.098, 0.020, 44, 10), "blue_dark")
    b.part("neck", ell((0.0, 0.660, -0.005), (0.105, 0.065, 0.100), 30, 20), "blue_dark")

    # gold vertical stripes down torso sides (from shoulder to leg)
    b.part("torso_stripe", bezier_tube((0.170, 0.630, 0.055), (0.195, 0.500, 0.070), (0.120, 0.350, 0.060),
                                       0.022, 0.020, stations=20, sectors=16), "gold", mirror=True)
    b.part("chest_dot", disc_xy((0.088, 0.635, 0.165), 0.015, 0.015, 20, 3, dome=0.006), "gold", mirror=True)

    # golden oval chest badge with three vertical "III" grooves
    b.part("badge_rim", disc_xy((0.0, 0.560, 0.178), 0.072, 0.055, 40, 4, dome=0.010), "gold_dk")
    b.part("badge_face", disc_xy((0.0, 0.560, 0.183), 0.065, 0.048, 40, 4, dome=0.011), "gold")
    for k, dx in enumerate((-0.024, 0.0, 0.024)):
        b.part("badge_bar_%d" % k,
               superell((dx, 0.560, 0.194), (0.007, 0.028, 0.005), n=3.0, sectors=18, rings=12), "gold_dk")

    # gold V-belt / briefs
    b.part("belt", ring_y(0.0, 0.362, -0.005, 0.175, 0.138, 0.027, 56, 12), "gold")
    b.part("briefs", superell((0.0, 0.325, 0.010), (0.168, 0.068, 0.130), n=3.0, sectors=44, rings=26), "gold")
    b.part("briefs_v", bezier_tube((0.125, 0.365, 0.100), (0.070, 0.310, 0.130), (0.0, 0.290, 0.130),
                                    0.016, 0.014, stations=16, sectors=14), "gold", mirror=True)
    b.part("belt_buckle", superell((0.0, 0.362, 0.140), (0.036, 0.028, 0.012), n=3.0, sectors=24, rings=14), "gold_lt")

    # ---------------- arms (T-pose, all vertices inside ay +/- ary) ----------------
    b.part("arm_main", superell((0.285, ay, 0.005), (0.105, ary, 0.068), n=2.6, sectors=44, rings=26),
           "blue", mirror=True, tag="arm")
    b.part("arm_delta", ell((0.215, ay, 0.005), (0.070, ary * 0.94, 0.068), 30, 18),
           "blue_hi", mirror=True, tag="arm")
    b.part("arm_stripe", bezier_tube((0.225, ay + ary * 0.65, 0.048), (0.315, ay + ary * 0.65, 0.048),
                                      (0.375, ay + ary * 0.45, 0.048),
                                      ary * 0.34, ary * 0.30, stations=16, sectors=14), "gold", mirror=True, tag="arm")
    b.part("arm_stripe_top", bezier_tube((0.225, ay + ary * 0.70, 0.010), (0.310, ay + ary * 0.70, 0.010),
                                          (0.375, ay + ary * 0.50, 0.010),
                                          ary * 0.30, ary * 0.26, stations=16, sectors=14), "gold", mirror=True, tag="arm")
    b.part("glove", superell((0.420, ay, 0.005), (0.058, ary * 0.92, 0.056), n=2.6, sectors=36, rings=22),
           "gold", mirror=True, tag="arm")
    b.part("fist", ell((0.465, ay, 0.008), (0.030, ary * 0.78, 0.042), 24, 16),
           "gold_lt", mirror=True, tag="arm")
    for k, dz in enumerate((-0.024, 0.0, 0.024)):
        b.part("finger_%d" % k, ell((0.478, ay, 0.008 + dz), (0.015, ary * 0.42, 0.013), 16, 10),
               "gold", mirror=True, tag="arm")
    # symmetric wrist devices (red / blue / silver circular dial with gold rim)
    b.part("wrist_rim", ring_x(0.372, ay, 0.005, ary * 0.78, ary * 0.92, 0.008, 32, 8), "gold", mirror=True, tag="arm")
    b.part("wrist_face", disc_xy((0.372, ay, 0.068), ary * 0.72, ary * 0.72, 26, 3, dome=0.006), "silver", mirror=True, tag="arm")
    b.part("wrist_dial", disc_xy((0.372, ay, 0.073), ary * 0.50, ary * 0.50, 22, 3, dome=0.004), "blue", mirror=True, tag="arm")
    b.part("wrist_dot", disc_xy((0.372, ay + ary * 0.15, 0.077), ary * 0.22, ary * 0.22, 16, 2, dome=0.003), "red", mirror=True, tag="arm")

    # ---------------- pig head ----------------
    b.part("head", ell(HEAD_C, HEAD_R, 52, 34), "skin")
    b.part("cheek_lower", ell((0.0, 0.720, 0.085), (0.165, 0.095, 0.120), 36, 24), "skin")
    # wide triangular pig ears flaring sideways
    ear = scale_geom(rc((0.180, 0.865, -0.015), 0.040, (0.255, 0.895, -0.020), 0.008,
                        sectors=24, cap_rings=4, lat_rings=5), 1.0, 1.0, 0.42, (0.0, 0.0, -0.015))
    b.part("ear", ear, "skin", mirror=True)
    b.part("ear_in", scale_geom(ell((0.208, 0.878, 0.008), (0.032, 0.016, 0.008), 22, 14,
                                    rotz=0.22), 1.0, 1.0, 0.6, (0.0, 0.0, 0.0)), "ear_in", mirror=True)

    # soft cheek blush (air-brushed)
    blush_patch(b, "blush", HEAD_C, HEAD_R, 0.72, -0.30, 0.24, 0.20, strength=0.75)

    # ---------------- blue hero mask + golden almond eyes ----------------
    def mask_top(th, u):
        c = math.exp(-((th / 0.14) ** 2))
        tip = max(0.04, (1.0 - abs(2.0 * u - 1.0)) ** 0.45)
        return (0.24 + 0.05 * math.sin(math.pi * u) - 0.09 * c) * tip

    def mask_bot(th, u):
        c = math.exp(-((th / 0.14) ** 2))
        taper = max(0.04, (1.0 - abs(2.0 * u - 1.0)) ** 0.7)
        return -0.26 * taper + 0.22 * c * taper

    def mask_col(u, v, th, ph):
        return lerp3(C(b, "mask"), C(b, "mask_hi"), smoothstep((v - 0.35) * 1.4))

    mask_geom, mask_cols = band_decal(HEAD_C, HEAD_R, -1.05, 1.05, mask_bot, mask_top,
                                      n_th=72, n_ph=12, offset=0.012, color_fn=mask_col)
    b.part("hero_mask", (mask_geom[0], mask_geom[1], mask_geom[2], mask_cols), mask_cols)

    # almond gold eye rings, white sclera, dark pupils, white glints — each layered on the mask
    for i, (th0, ph0, dt, dp, off, key) in enumerate([
        (0.46, 0.035, 0.305, 0.150, 0.016, "gold_lt"),
        (0.46, 0.035, 0.225, 0.105, 0.019, "white"),
        (0.47, 0.035, 0.135, 0.088, 0.022, "pupil"),
        (0.42, 0.075, 0.045, 0.034, 0.025, "white"),
    ]):
        b.part("eye_layer_%d" % i,
               oval_decal(HEAD_C, HEAD_R, th0, ph0, dt, dp, offset=off,
                          sectors=28, rings=4, color_fn=lambda rho, u, v, k=key: C(b, k),
                          taper=0.8, taper_rim=False),
               key, mirror=True)
    # thick golden angry eyebrows above the blue mask (inner low, outer high, 3D volume)
    brow_main = bezier_tube((0.050, 0.868, 0.181), (0.105, 0.899, 0.138), (0.158, 0.898, 0.068),
                            0.017, 0.007, stations=18, sectors=14, r_mid=0.016)
    b.part("brow", brow_main, "gold", mirror=True)
    brow_hi = bezier_tube((0.055, 0.877, 0.186), (0.105, 0.907, 0.144), (0.150, 0.904, 0.078),
                          0.005, 0.003, stations=14, sectors=10, r_mid=0.005)
    b.part("brow_highlight", brow_hi, "gold_lt", mirror=True)

    # ---------------- snout, nostrils, confident toothy grin ----------------
    b.part("snout", ell((0.0, 0.752, 0.187), (0.070, 0.048, 0.055), 36, 24), "snout")
    b.part("nostril", ell((0.026, 0.758, 0.238), (0.010, 0.015, 0.008), 18, 12), "nostril", mirror=True)

    # The smile sits on the protruding lower-cheek ellipsoid (below the snout), so it
    # cannot be occluded by the cheek volume.
    CH_C = (0.0, 0.720, 0.085)
    CH_R = (0.165, 0.095, 0.120)

    def mouth_lo(th, u):
        return -0.74 + 0.22 * ((2.0 * u - 1.0) ** 2)

    def mouth_hi(th, u):
        return -0.30 + 0.22 * ((2.0 * u - 1.0) ** 2)

    def cq_mouth_col(u, v, th, ph):
        return C(b, "white") if v > 0.62 else C(b, "mouth")

    g_geom, g_cols = band_decal(CH_C, CH_R, -0.80, 0.80, mouth_lo, mouth_hi,
                                n_th=56, n_ph=14, offset=0.014, color_fn=cq_mouth_col)
    b.part("mouth_cavity", (g_geom[0], g_geom[1], g_geom[2], g_cols), g_cols)

    # lower-lip contour following the smile arc
    lip_pts, lip_rads = [], []
    for k in range(25):
        u = k / 24.0
        th = -0.80 + 1.60 * u
        ph = mouth_lo(th, u)
        p, n = ellipsoid_surface(CH_C, CH_R, th, ph)
        lip_pts.append(add(p, mul(n, 0.0145)))
        lip_rads.append(0.0032 + 0.0014 * (1.0 - abs(2.0 * u - 1.0)))
    b.part("lower_lip", tube3d(lip_pts, lip_rads, sectors=10), "skin_shade")
    b.part("tongue", ell((0.0, 0.666, 0.186), (0.030, 0.008, 0.012), 24, 14), "tongue")

    # ---------------- orange-gold flame hair crest (symmetric, taller and swept back) ----------------
    hair_strands = [
        ((0.0, 0.930, 0.045), (0.0, 1.055, 0.005), (0.0, 1.090, -0.125), 0.055, 0.046, 0.004),
        ((0.050, 0.925, 0.035), (0.125, 1.040, -0.030), (0.190, 1.020, -0.125), 0.044, 0.034, 0.004),
        ((0.080, 0.900, 0.080), (0.165, 0.965, 0.040), (0.220, 0.945, -0.070), 0.032, 0.024, 0.004),
        ((0.030, 0.930, 0.100), (0.060, 0.990, 0.115), (0.100, 0.965, 0.085), 0.026, 0.020, 0.004),
    ]
    for k, (p0, pc, p2, r0, rm, r1) in enumerate(hair_strands):
        g = bezier_tube(p0, pc, p2, r0, r1, stations=20, sectors=18, r_mid=rm)
        b.part("flame_%d" % k, tube_gradient(g, C(b, "hair_base"), C(b, "hair_tip")),
               C(b, "hair_base"), mirror=(k > 0))
    b.part("hair_base", ell((0.0, 0.935, 0.010), (0.105, 0.045, 0.095), 32, 20), "hair_base")
    return b


# ======================================================================================
# 波比 bobi — huge pink head / navy-brown knit beanie / thick black square glasses / overalls
# ======================================================================================

def build_bobi(ay, ary):
    b = CharBuilder(BOBI_PAL)
    HEAD_C = (0.0, 0.700, 0.020)
    HEAD_R = (0.275, 0.225, 0.225)

    def head_z(x, y):
        q = 1.0 - (x / HEAD_R[0]) ** 2 - ((y - HEAD_C[1]) / HEAD_R[1]) ** 2
        return HEAD_C[2] + HEAD_R[2] * math.sqrt(max(0.02, q))

    # ---------------- short brown overall legs + dark brown shoes ----------------
    b.part("shoe", ell((0.105, 0.045, 0.055), (0.075, 0.045, 0.105), 34, 22), "shoe", mirror=True)
    b.part("shoe_toe", ell((0.105, 0.045, 0.130), (0.064, 0.036, 0.048), 28, 18), "shoe_hi", mirror=True)
    b.part("shoe_sole", ring_y(0.105, 0.022, 0.055, 0.072, 0.100, 0.010, 36, 8), "stitch", mirror=True)
    b.part("overall_leg", ell((0.098, 0.155, 0.005), (0.078, 0.105, 0.082), 34, 22), "overall", mirror=True)
    b.part("leg_cuff", ring_y(0.098, 0.078, 0.005, 0.076, 0.080, 0.011, 36, 8), "overall_dk", mirror=True)

    # ---------------- chubby body: blue tee + brown overalls ----------------
    b.part("body", superell((0.0, 0.295, -0.005), (0.190, 0.150, 0.155), n=2.6, sectors=48, rings=30), "overall")
    b.part("belly_bib", superell((0.0, 0.315, 0.100), (0.145, 0.115, 0.075), n=3.0, sectors=40, rings=26), "overall")
    b.part("shirt_chest", ell((0.0, 0.455, 0.005), (0.185, 0.105, 0.155), 40, 26), "shirt")
    b.part("shirt_upper", ell((0.0, 0.500, 0.000), (0.140, 0.070, 0.125), 36, 22), "shirt")
    b.part("shirt_collar", ring_y(0.0, 0.520, 0.000, 0.115, 0.105, 0.016, 44, 10), "shirt_dk")
    b.part("bib", superell((0.0, 0.390, 0.120), (0.098, 0.070, 0.045), n=3.2, sectors=36, rings=24), "overall")
    b.part("bib_top", ring_y(0.0, 0.440, 0.115, 0.096, 0.042, 0.007, 40, 8), "stitch")
    # front pocket with stitched outline
    b.part("pocket", superell((0.0, 0.280, 0.172), (0.072, 0.048, 0.016), n=3.5, sectors=32, rings=20), "overall_dk")
    b.part("pocket_seam",
           loop_tube_xy(rounded_rect_path(0.0, 0.280, 0.068, 0.044, 0.012, 6),
                        lambda x, y: 0.185, 0.004, tube_sectors=8), "stitch")
    # two brown shoulder straps with large oval yellow buttons
    b.part("strap_front", bezier_tube((0.120, 0.415, 0.145), (0.145, 0.475, 0.105), (0.150, 0.480, 0.010),
                                       0.026, 0.024, stations=16, sectors=14), "overall", mirror=True)
    b.part("strap_back", bezier_tube((0.150, 0.480, 0.010), (0.135, 0.440, -0.115), (0.115, 0.365, -0.120),
                                      0.024, 0.022, stations=16, sectors=14), "overall", mirror=True)
    b.part("button_rim", disc_xy((0.110, 0.405, 0.162), 0.026, 0.032, 28, 4, dome=0.008), "overall_dk", mirror=True)
    b.part("button", disc_xy((0.110, 0.405, 0.167), 0.022, 0.028, 28, 4, dome=0.009), "button", mirror=True)
    b.part("button_hole", ell((0.110, 0.405, 0.176), (0.006, 0.012, 0.005), 14, 10), "stitch", mirror=True)

    # ---------------- short T-pose arms (blue sleeves + pink hands) ----------------
    b.part("sleeve", superell((0.250, ay, 0.000), (0.075, ary, 0.062), n=2.6, sectors=36, rings=22),
           "shirt", mirror=True, tag="arm")
    b.part("sleeve_cuff", ring_x(0.310, ay, 0.000, ary * 0.85, 0.056, 0.010, 36, 8), "shirt_dk", mirror=True, tag="arm")
    b.part("hand", ell((0.365, ay, 0.005), (0.055, ary * 0.90, 0.048), 32, 20), "skin", mirror=True, tag="arm")
    for k, dz in enumerate((-0.026, 0.0, 0.026)):
        b.part("finger_%d" % k, ell((0.410, ay, 0.005 + dz), (0.022, ary * 0.50, 0.014), 18, 12),
               "skin", mirror=True, tag="arm")

    # ---------------- huge round pig head ----------------
    b.part("head", ell(HEAD_C, HEAD_R, 56, 36), "skin")
    b.part("ear", ell((0.255, 0.790, -0.020), (0.068, 0.058, 0.032), 30, 20), "skin", mirror=True)
    b.part("ear_in", ell((0.268, 0.790, 0.005), (0.045, 0.038, 0.014), 22, 14), "ear_in", mirror=True)
    blush_patch(b, "blush", HEAD_C, HEAD_R, 0.85, -0.44, 0.28, 0.22, strength=0.80)

    # ---------------- dark charcoal triangular bangs under the beanie ----------------
    for k, (x0, x1, ytip) in enumerate([
        (0.000, 0.065, 0.785),
        (0.065, 0.140, 0.790),
        (0.140, 0.215, 0.805),
    ]):
        g = bezier_tube((x0, 0.858, head_z(x0, 0.858) + 0.006),
                        ((x0 + x1) * 0.5, 0.835, head_z((x0 + x1) * 0.5, 0.835) + 0.010),
                        (x1, ytip, head_z(x1, ytip) + 0.005),
                        0.023, 0.004, stations=16, sectors=14, r_mid=0.018)
        b.part("bang_%d" % k, g, "hair", mirror=True)

    # ---------------- navy-brown ribbed knit beanie ----------------
    b.part("beanie_dome", ell((0.0, 0.925, -0.010), (0.185, 0.075, 0.155), 48, 32), "beanie")
    for k, (yy, rx, rz, tr, key) in enumerate([
        (0.895, 0.200, 0.168, 0.018, "beanie_dk"),
        (0.870, 0.218, 0.182, 0.022, "beanie"),
        (0.845, 0.222, 0.185, 0.020, "beanie_hi"),
    ]):
        b.part("brim_%d" % k, ring_y(0.0, yy, -0.010, rx, rz, tr, 64, 12), key)
    # vertical knit ribs around the dome for a tactile wool look
    for k in range(20):
        th = 2.0 * math.pi * k / 20.0
        p0 = (0.195 * math.sin(th), 0.880, -0.010 + 0.162 * math.cos(th))
        p1 = (0.162 * math.sin(th), 0.955, -0.010 + 0.135 * math.cos(th))
        p2 = (0.065 * math.sin(th), 0.992, -0.010 + 0.055 * math.cos(th))
        b.part("knit_rib_%d" % k, bezier_tube(p0, p1, p2, 0.006, 0.004, stations=10, sectors=8), "beanie_hi")

    # ---------------- thick black rounded-square glasses hugging the face ----------------
    def frame_z(x, y):
        return head_z(x, y) + 0.022

    for side in (1.0, -1.0):
        cx = side * 0.118
        path = rounded_rect_path(cx, 0.705, 0.092, 0.070, 0.024, per_corner=8)
        b.part("glasses_frame_%s" % ("R" if side > 0 else "L"),
               loop_tube_xy(path, frame_z, 0.015, tube_sectors=12), "frame")
        b.part("lens_%s" % ("R" if side > 0 else "L"),
               oval_decal(HEAD_C, HEAD_R, side * 0.44, 0.02, 0.31, 0.28,
                          offset=0.010, sectors=32, rings=4, color_fn=lambda rho, u, v: C(b, "lens")),
               "lens")
        b.part("eye_white_%s" % ("R" if side > 0 else "L"),
               oval_decal(HEAD_C, HEAD_R, side * 0.44, 0.02, 0.245, 0.225,
                          offset=0.014, sectors=32, rings=4, color_fn=lambda rho, u, v: C(b, "white")),
               "white")
        b.part("iris_%s" % ("R" if side > 0 else "L"),
               oval_decal(HEAD_C, HEAD_R, side * 0.44, 0.015, 0.145, 0.185,
                          offset=0.018, sectors=28, rings=4, color_fn=lambda rho, u, v: C(b, "iris")),
               "iris")
        b.part("pupil_%s" % ("R" if side > 0 else "L"),
               oval_decal(HEAD_C, HEAD_R, side * 0.44, 0.015, 0.100, 0.135,
                          offset=0.021, sectors=24, rings=4, color_fn=lambda rho, u, v: C(b, "pupil")),
               "pupil")
        b.part("glint_%s" % ("R" if side > 0 else "L"),
               oval_decal(HEAD_C, HEAD_R, side * 0.39, 0.090, 0.045, 0.052,
                          offset=0.024, sectors=18, rings=3, color_fn=lambda rho, u, v: C(b, "white")),
               "white")

    # wide black bridge + temples going back around the head
    b.part("glasses_bridge", bezier_tube((-0.032, 0.705, frame_z(0.032, 0.705)),
                                          (0.0, 0.715, frame_z(0.0, 0.715) + 0.010),
                                          (0.032, 0.705, frame_z(0.032, 0.705)),
                                          0.017, 0.017, stations=14, sectors=12), "frame")
    b.part("glasses_temple", bezier_tube((0.208, 0.730, head_z(0.208, 0.730) + 0.012),
                                          (0.250, 0.740, 0.090), (0.250, 0.750, -0.060),
                                          0.013, 0.010, stations=16, sectors=10), "frame", mirror=True)
    # thick black expressive eyebrows above the frames
    b.part("brow", bezier_tube((0.055, 0.810, head_z(0.055, 0.810) + 0.010),
                                (0.120, 0.830, head_z(0.120, 0.830) + 0.012),
                                (0.190, 0.810, head_z(0.190, 0.810) + 0.008),
                                0.016, 0.012, stations=16, sectors=12), "brow", mirror=True)

    # ---------------- big snout + huge open toothy grin ----------------
    b.part("snout", ell((0.0, 0.608, 0.228), (0.078, 0.050, 0.052), 40, 26), "snout")
    b.part("nostril", ell((0.028, 0.613, 0.276), (0.009, 0.014, 0.007), 18, 12), "nostril", mirror=True)

    def grin_lo(th, u):
        return -1.00 + 0.30 * ((2.0 * u - 1.0) ** 2)

    def grin_hi(th, u):
        return -0.66 + 0.26 * ((2.0 * u - 1.0) ** 2)

    def bobi_mouth_col(u, v, th, ph):
        if v > 0.80 or v < 0.14:
            return C(b, "white")
        return C(b, "mouth")

    g_geom, g_cols = band_decal(HEAD_C, HEAD_R, -0.88, 0.88, grin_lo, grin_hi,
                                n_th=56, n_ph=14, offset=0.011, color_fn=bobi_mouth_col)
    b.part("mouth_cavity", (g_geom[0], g_geom[1], g_geom[2], g_cols), g_cols)
    b.part("tongue", ell((0.0, 0.525, 0.155), (0.040, 0.010, 0.016), 24, 14), "tongue")
    return b


# ======================================================================================
# 猪猪侠 zhuzhuxia — red hooded onesie / twin yellow visors / yellow cuffs / GG belly badge
# ======================================================================================

def build_zhuzhuxia(ay, ary):
    b = CharBuilder(ZX_PAL)
    HEAD_C = (0.0, 0.780, -0.010)
    HEAD_R = (0.232, 0.208, 0.205)
    FACE_C = (0.0, 0.755, 0.075)
    FACE_R = (0.175, 0.150, 0.155)

    # ---------------- short red legs + slightly upturned red boots ----------------
    b.part("boot_sole", ell((0.100, 0.032, 0.060), (0.072, 0.032, 0.100), 32, 22), "red_dk", mirror=True)
    b.part("boot", ell((0.100, 0.078, 0.045), (0.074, 0.078, 0.088), 34, 22), "red", mirror=True)
    b.part("boot_toe", ell((0.100, 0.068, 0.120), (0.060, 0.038, 0.055), 28, 18), "red_hi", mirror=True)
    b.part("leg", ell((0.095, 0.175, 0.000), (0.074, 0.100, 0.078), 34, 22), "red", mirror=True)

    # ---------------- pear-shaped red onesie ----------------
    b.part("body_lower", superell((0.0, 0.315, 0.005), (0.182, 0.145, 0.165), n=2.6, sectors=52, rings=32), "red")
    b.part("body_chest", superell((0.0, 0.450, 0.000), (0.182, 0.135, 0.150), n=2.6, sectors=44, rings=28), "red")
    b.part("belly", ell((0.0, 0.305, 0.105), (0.160, 0.115, 0.085), 36, 24), "red_hi")
    b.part("neck", ell((0.0, 0.575, -0.005), (0.150, 0.105, 0.145), 40, 26), "red")
    b.part("collar", ring_y(0.0, 0.558, -0.005, 0.140, 0.135, 0.011, 48, 10), "red")

    # gold oval belly badge with two dark vertical "GG eyes"
    b.part("belly_badge_rim", disc_xy((0.0, 0.315, 0.192), 0.080, 0.054, 42, 4, dome=0.010), "red_dk")
    b.part("belly_badge", disc_xy((0.0, 0.315, 0.198), 0.073, 0.047, 42, 4, dome=0.011), "gold")
    b.part("badge_eye", disc_xy((0.025, 0.315, 0.210), 0.012, 0.019, 22, 3, dome=0.004), "mouth", mirror=True)
    b.part("badge_glint", disc_xy((0.022, 0.322, 0.214), 0.004, 0.006, 12, 2, dome=0.002), "white", mirror=True)

    # ---------------- T-pose arms: red sleeves + yellow cuffs + red gloves ----------------
    b.part("arm_main", superell((0.270, ay, 0.000), (0.090, ary, 0.060), n=2.6, sectors=38, rings=24),
           "red", mirror=True, tag="arm")
    b.part("cuff", ring_x(0.345, ay, 0.000, ary * 0.82, 0.054, 0.012, 40, 10), "gold", mirror=True, tag="arm")
    b.part("glove", ell((0.405, ay, 0.005), (0.058, ary * 0.90, 0.052), 32, 20), "red", mirror=True, tag="arm")
    for k, dz in enumerate((-0.024, 0.0, 0.024)):
        b.part("finger_%d" % k, ell((0.450, ay, 0.005 + dz), (0.020, ary * 0.45, 0.014), 18, 12),
               "red_hi", mirror=True, tag="arm")

    # ---------------- red hood + pink face ----------------
    b.part("hood", ell(HEAD_C, HEAD_R, 60, 40), "red")
    b.part("hood_back", ell((0.0, 0.735, -0.075), (0.185, 0.155, 0.105), 44, 28), "red_hi")
    b.part("face", ell(FACE_C, FACE_R, 56, 36), "skin")
    rim_pts = []
    for k in range(56):
        th = 2.0 * math.pi * k / 56
        rim_pts.append((0.172 * math.sin(th), 0.755 + 0.147 * math.cos(th)))
    b.part("hood_rim", loop_tube_xy(rim_pts, lambda x, y: 0.105 + 0.030 * (1.0 - (x / 0.172) ** 2),
                                    0.006, tube_sectors=10), "red_hi")
    b.part("ear", ell((0.235, 0.880, -0.010), (0.058, 0.054, 0.028), 30, 20), "skin", mirror=True)
    b.part("ear_in", ell((0.245, 0.880, 0.012), (0.036, 0.034, 0.012), 22, 14), "ear_in", mirror=True)

    # twin golden forehead visor plates with red outline (conforming decals)
    for side in (1.0, -1.0):
        tag = "R" if side > 0 else "L"
        b.part("visor_outline_%s" % tag,
               oval_decal(HEAD_C, HEAD_R, side * 0.37, 0.72, 0.31, 0.145,
                          offset=0.008, sectors=28, rings=4, taper=0.7, taper_rim=False,
                          color_fn=lambda rho, u, v: C(b, "red_dk")),
               "red_dk")
        b.part("visor_%s" % tag,
               oval_decal(HEAD_C, HEAD_R, side * 0.37, 0.72, 0.26, 0.110,
                          offset=0.011, sectors=28, rings=4, taper=0.7, taper_rim=False,
                          color_fn=lambda rho, u, v: C(b, "gold")),
               "gold")

    # ---------------- face details ----------------
    blush_patch(b, "blush", FACE_C, FACE_R, 0.72, -0.30, 0.25, 0.20, strength=0.75)
    b.part("eye_white", ell((0.072, 0.800, 0.208), (0.040, 0.052, 0.024), 30, 20), "white", mirror=True)
    b.part("pupil", ell((0.075, 0.797, 0.228), (0.022, 0.030, 0.015), 24, 16), "pupil", mirror=True)
    b.part("glint", ell((0.066, 0.816, 0.240), (0.009, 0.010, 0.007), 14, 10), "white", mirror=True)
    b.part("brow", bezier_tube((0.040, 0.862, 0.198), (0.075, 0.872, 0.205), (0.110, 0.858, 0.190),
                                0.006, 0.004, stations=12, sectors=10), "brow", mirror=True)
    b.part("snout", ell((0.0, 0.695, 0.218), (0.072, 0.052, 0.052), 40, 26), "snout")
    b.part("nostril", ell((0.025, 0.700, 0.266), (0.009, 0.014, 0.007), 18, 12), "nostril", mirror=True)

    def mouth_lo(th, u):
        return -0.88 + 0.22 * ((2.0 * u - 1.0) ** 2)

    def mouth_hi(th, u):
        return -0.52 + 0.22 * ((2.0 * u - 1.0) ** 2)

    def zx_mouth_col(u, v, th, ph):
        return C(b, "white") if v > 0.78 else C(b, "mouth")

    g_geom, g_cols = band_decal(FACE_C, FACE_R, -0.70, 0.70, mouth_lo, mouth_hi,
                                n_th=48, n_ph=12, offset=0.011, color_fn=zx_mouth_col)
    b.part("mouth_cavity", (g_geom[0], g_geom[1], g_geom[2], g_cols), g_cols)
    b.part("tongue", ell((0.0, 0.635, 0.185), (0.034, 0.010, 0.015), 24, 14), "tongue")
    return b


# --------------------------------------------------------------------------------------
# GLB encoding / parsing / verification (unchanged contract from nailong + initial build)
# --------------------------------------------------------------------------------------

def build_glb_bytes(pos, nrm, col, idx):
    vcount = len(pos)
    assert len(nrm) == vcount and len(col) == vcount
    idx_comp = USHORT if vcount < 65536 else UINT
    idx_fmt = "H" if idx_comp == USHORT else "I"
    pbuf = struct.pack("<" + "f" * (3 * vcount), *(v for p in pos for v in p))
    nbuf = struct.pack("<" + "f" * (3 * vcount), *(v for n in nrm for v in n))
    cbuf = struct.pack("<" + "f" * (3 * vcount), *(v for c in col for v in c))
    ibuf = struct.pack("<" + idx_fmt * len(idx), *idx)
    binbuf = bytearray()
    offsets = []
    for blob in (pbuf, nbuf, cbuf, ibuf):
        offsets.append(len(binbuf))
        binbuf += blob
    xs, ys, zs = [p[0] for p in pos], [p[1] for p in pos], [p[2] for p in pos]
    pmin, pmax = (min(xs), min(ys), min(zs)), (max(xs), max(ys), max(zs))
    v_pos, v_nrm, v_col, v_idx = range(4)
    views = [
        {"buffer": 0, "byteOffset": offsets[v_pos], "byteLength": len(pbuf), "target": ARRAY_BUFFER},
        {"buffer": 0, "byteOffset": offsets[v_nrm], "byteLength": len(nbuf), "target": ARRAY_BUFFER},
        {"buffer": 0, "byteOffset": offsets[v_col], "byteLength": len(cbuf), "target": ARRAY_BUFFER},
        {"buffer": 0, "byteOffset": offsets[v_idx], "byteLength": len(ibuf), "target": ELEMENT_ARRAY_BUFFER},
    ]
    accessors = [
        {"bufferView": v_pos, "byteOffset": 0, "componentType": FLOAT, "count": vcount,
         "type": "VEC3", "min": [pmin[0], pmin[1], pmin[2]], "max": [pmax[0], pmax[1], pmax[2]]},
        {"bufferView": v_nrm, "byteOffset": 0, "componentType": FLOAT, "count": vcount, "type": "VEC3"},
        {"bufferView": v_col, "byteOffset": 0, "componentType": FLOAT, "count": vcount, "type": "VEC3"},
        {"bufferView": v_idx, "byteOffset": 0, "componentType": idx_comp, "count": len(idx), "type": "SCALAR"},
    ]
    gltf = {
        "asset": {"version": "2.0", "generator": GENERATOR},
        "scene": 0,
        "scenes": [{"name": "Scene", "nodes": [0]}],
        "nodes": [{"name": "NailongRoot", "mesh": 0}],
        "meshes": [{"name": "GGBondMesh", "primitives": [{
            "attributes": {"POSITION": 0, "NORMAL": 1, "COLOR_0": 2},
            "indices": 3, "material": 0, "mode": 4}]}],
        "materials": [{"name": "GGBondMat", "pbrMetallicRoughness": {
            "baseColorFactor": [1.0, 1.0, 1.0, 1.0], "metallicFactor": 0.0, "roughnessFactor": ROUGHNESS}}],
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"byteLength": len(binbuf)}],
    }
    json_bytes = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    json_bytes += b" " * ((-len(json_bytes)) % 4)
    bin_bytes = bytes(binbuf) + b"\x00" * ((-len(binbuf)) % 4)
    total = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)
    glb = bytearray()
    glb += struct.pack("<4sII", b"glTF", 2, total)
    glb += struct.pack("<I4s", len(json_bytes), b"JSON") + json_bytes
    glb += struct.pack("<I4s", len(bin_bytes), b"BIN\x00") + bin_bytes
    assert len(glb) == total
    return bytes(glb)


def parse_glb(path):
    """Re-read a GLB and validate container, structure, accessors, winding and geometry."""
    with open(path, "rb") as fh:
        raw = fh.read()
    magic, version, total = struct.unpack_from("<4sII", raw, 0)
    assert magic == b"glTF" and version == 2, "bad GLB header"
    assert total == len(raw) and total % 4 == 0, "bad total length"
    jlen, jtype = struct.unpack_from("<I4s", raw, 12)
    assert jtype == b"JSON" and jlen % 4 == 0, "bad JSON chunk"
    gltf = json.loads(raw[20:20 + jlen].decode("utf-8"))
    boff = 20 + jlen
    blen, btype = struct.unpack_from("<I4s", raw, boff)
    assert btype == b"BIN\x00" and blen % 4 == 0, "bad BIN chunk"
    assert boff + 8 + blen == total, "BIN chunk does not end at file end"
    bin_data = raw[boff + 8: boff + 8 + blen]

    assert gltf["asset"] == {"version": "2.0", "generator": GENERATOR}
    assert len(gltf["scenes"]) == 1 and gltf["scenes"][0]["nodes"] == [0] and gltf.get("scene", 0) == 0
    assert len(gltf["nodes"]) == 1 and gltf["nodes"][0]["name"] == "NailongRoot"
    node = gltf["nodes"][0]
    for k in ("matrix", "translation", "rotation", "scale", "children"):
        assert k not in node, "root node must carry no transform"
    assert node["mesh"] == 0 and len(gltf["meshes"]) == 1
    prims = gltf["meshes"][0]["primitives"]
    assert len(prims) == 1, "must be a single primitive"
    prim = prims[0]
    assert set(prim["attributes"].keys()) == {"POSITION", "NORMAL", "COLOR_0"}
    mat = gltf["materials"][0]
    assert len(gltf["materials"]) == 1 and prim.get("material") == 0
    mr = mat["pbrMetallicRoughness"]
    assert mr["baseColorFactor"] == [1.0, 1.0, 1.0, 1.0] and mr["metallicFactor"] == 0.0
    assert abs(mr["roughnessFactor"] - ROUGHNESS) < 1e-9
    assert "baseColorTexture" not in mr and "normalTexture" not in mat

    buffers = gltf["buffers"]
    assert len(buffers) == 1 and "uri" not in buffers[0]
    buf_len = buffers[0]["byteLength"]
    assert buf_len <= len(bin_data)
    views = gltf["bufferViews"]
    vranges = []
    for vi, v in enumerate(views):
        off, ln = v["byteOffset"], v["byteLength"]
        assert v["buffer"] == 0 and off % 4 == 0 and off >= 0 and ln > 0 and off + ln <= buf_len
        vranges.append((off, off + ln))
    for vi in range(len(vranges) - 1):
        assert vranges[vi][1] <= vranges[vi + 1][0], "bufferViews overlap"

    comp_size = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4}
    type_ncomp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
    acc_info = []
    for ai, a in enumerate(gltf["accessors"]):
        bv = views[a["bufferView"]]
        csz, ncomp = comp_size[a["componentType"]], type_ncomp[a["type"]]
        stride = bv.get("byteStride", csz * ncomp)
        need = a.get("byteOffset", 0) + stride * (a["count"] - 1) + csz * ncomp
        assert need <= bv["byteLength"] and bv["byteLength"] <= buf_len
        acc_info.append((a, csz, ncomp, stride))

    def read_acc(ai):
        a, csz, ncomp, stride = acc_info[ai]
        bv = views[a["bufferView"]]
        start = bv["byteOffset"] + a.get("byteOffset", 0)
        fmt = {5126: "f", 5123: "H", 5125: "I"}[a["componentType"]]
        flat = struct.unpack_from("<" + fmt * ncomp * a["count"], bin_data, start)
        if ncomp == 1:
            return list(flat)
        return [flat[i:i + ncomp] for i in range(0, len(flat), ncomp)]

    pos = read_acc(prim["attributes"]["POSITION"])
    nrm = read_acc(prim["attributes"]["NORMAL"])
    col = read_acc(prim["attributes"]["COLOR_0"])
    idx = read_acc(prim["indices"])
    vcount = len(pos)
    assert len(nrm) == vcount and len(col) == vcount and len(idx) % 3 == 0
    idx_acc = gltf["accessors"][prim["indices"]]
    assert idx_acc["componentType"] == (USHORT if vcount < 65536 else UINT)
    assert 0 <= min(idx) and max(idx) < vcount, "indices out of range"

    pa = gltf["accessors"][prim["attributes"]["POSITION"]]
    xs, ys, zs = [p[0] for p in pos], [p[1] for p in pos], [p[2] for p in pos]
    bmin, bmax = (min(xs), min(ys), min(zs)), (max(xs), max(ys), max(zs))
    for k in range(3):
        assert abs(pa["min"][k] - bmin[k]) < 1e-6 and abs(pa["max"][k] - bmax[k]) < 1e-6

    bad_normals = sum(1 for n in nrm if abs(math.sqrt(n[0] ** 2 + n[1] ** 2 + n[2] ** 2) - 1.0) > 1e-3)
    bad_colors = sum(1 for c in col if min(c) < -1e-6 or max(c) > 1.0 + 1e-6)
    min_area, min_dot, degenerate = float("inf"), 1.0, 0
    for t in range(0, len(idx), 3):
        ia, ib, ic = idx[t], idx[t + 1], idx[t + 2]
        ax, ay_, az = pos[ia]
        ux, uy, uz = pos[ib][0] - ax, pos[ib][1] - ay_, pos[ib][2] - az
        vx, vy, vz = pos[ic][0] - ax, pos[ic][1] - ay_, pos[ic][2] - az
        nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
        ln = math.sqrt(nx * nx + ny * ny + nz * nz)
        area = 0.5 * ln
        if area < 1e-9:
            degenerate += 1
            continue
        min_area = min(min_area, area)
        sx = nrm[ia][0] + nrm[ib][0] + nrm[ic][0]
        sy = nrm[ia][1] + nrm[ib][1] + nrm[ic][1]
        sz = nrm[ia][2] + nrm[ib][2] + nrm[ic][2]
        sl = math.sqrt(sx * sx + sy * sy + sz * sz)
        if sl > 1e-9:
            min_dot = min(min_dot, (nx * sx + ny * sy + nz * sz) / (ln * sl))
    assert degenerate == 0, "%d degenerate triangles" % degenerate
    assert min_dot > 0.0, "flipped winding (min dot %.4f)" % min_dot
    assert bad_normals == 0 and bad_colors == 0

    return {
        "path": path, "size": len(raw), "vertex_count": vcount, "triangle_count": len(idx) // 3,
        "index_count": len(idx), "idx_component": idx_acc["componentType"], "idx_max": max(idx),
        "bbox_min": bmin, "bbox_max": bmax, "json_chunk_len": jlen, "bin_chunk_len": blen,
        "min_area": min_area, "min_dot": min_dot, "bad_normals": bad_normals, "bad_colors": bad_colors,
        "pos": pos, "idx": idx, "col": col, "accessors": gltf["accessors"], "bufferViews": views,
    }


def _hex_of_linear(c):
    def to_srgb(u):
        return 12.92 * u if u <= 0.0031308 else 1.055 * (u ** (1.0 / 2.4)) - 0.055
    return "#%02X%02X%02X" % tuple(int(round(max(0.0, min(1.0, to_srgb(v))) * 255)) for v in c)


def color_summary(b, st):
    """Print sRGB hex colour distribution in descending vertex count order."""
    counts = {}
    for name, lin in b.palette.items():
        counts.setdefault(_hex_of_linear(lin), [0, name])
        counts[_hex_of_linear(lin)][0] += b.color_count.get(name, 0)
    remainder = st["vertex_count"] - sum(v[0] for v in counts.values())
    if remainder > 0:
        counts["(gradient/other)"] = [remainder, ""]
    top = sorted(counts.items(), key=lambda kv: -kv[1][0])
    print("  colour distribution (linear COLOR_0 -> sRGB hex, by vertex count):")
    for hx, (cnt, label) in top[:10]:
        print("    %-20s %6d vertices  (%.1f%%)  %s" % (hx, cnt, 100.0 * cnt / st["vertex_count"], label))


def finalize(name, builder_fn, out_dir):
    # Two-pass build: probe the design-space normalisation scale, then place the T-pose arm
    # centre at 0.470/s so the final arm vertices land exactly inside the 0.070-wide band.
    probe = builder_fn(ARM_CENTER, ARM_RADIUS)
    pys = [p[1] for p in probe.pos]
    probe_min_y, probe_max_y = min(pys), max(pys)
    scale = 1.0 / (probe_max_y - probe_min_y)
    ay = probe_min_y + ARM_CENTER / scale
    ary = ARM_RADIUS / scale
    b = builder_fn(ay, ary)

    pos, nrm, col, idx = b.pos, b.nrm, b.col, b.idx
    xs, ys = [p[0] for p in pos], [p[1] for p in pos]
    pre_min_y, pre_max_y = min(ys), max(ys)
    pre_cx = 0.5 * (min(xs) + max(xs))
    final_scale = 1.0 / (pre_max_y - pre_min_y)
    pos = [((x - pre_cx) * final_scale, (y - pre_min_y) * final_scale, z) for (x, y, z) in pos]
    nnrm = []
    for nx, ny, nz in nrm:
        ln = math.sqrt(nx * nx + ny * ny + nz * nz)
        nnrm.append((nx / ln, ny / ln, nz / ln))
    nrm = nnrm
    print("\n[%s] raw parts=%d vertices=%d triangles=%d  pre minY=%.6f maxY=%.6f  scale=%.6f"
          % (name, len(b.parts), len(pos), len(idx) // 3, pre_min_y, pre_max_y, final_scale))

    glb = build_glb_bytes(pos, nrm, col, idx)
    out_path = os.path.join(out_dir, name + ".glb")
    os.makedirs(out_dir, exist_ok=True)
    with open(out_path, "wb") as fh:
        fh.write(glb)
    st = parse_glb(out_path)
    M.print_report(st, "SELF-CHECK " + name + ".glb")

    bmin, bmax = st["bbox_min"], st["bbox_max"]
    assert abs(bmax[1] - 1.0) <= 1e-3, "maxY must be 1.0"
    assert abs(bmin[1]) <= 1e-3, "minY must be 0"
    assert abs(bmin[0] + bmax[0]) < 1e-3, "bbox x must be centred"
    assert 28000 <= st["vertex_count"] <= 55000, "vertex budget 28k-55k exceeded: %d" % st["vertex_count"]
    assert st["idx_component"] == USHORT, "indices must remain uint16"
    assert 500 * 1024 <= st["size"] <= 2 * 1024 * 1024, "file size must be 0.5-2 MB"

    # exact X mirror symmetry check (vertex set)
    vset = set((round(p[0], 4), round(p[1], 4), round(p[2], 4)) for p in st["pos"])
    asym = sum(1 for (x, y, z) in vset if (-x, y, z) not in vset)
    assert asym == 0, "%d asymmetric vertices" % asym

    aylo, ayhi = M.vertex_ranges_y(st["pos"], b.tags["arm"])
    axlo, axhi, _, _ = M.vertex_ranges_xz(st["pos"], b.tags["arm"])
    n_arm = sum(c for _, c in b.tags["arm"])
    print("  arm vertices: %d   y range [%.4f, %.4f]   x range [%.4f, %.4f]"
          % (n_arm, aylo, ayhi, axlo, axhi))
    assert aylo >= ARM_Y_BAND[0] and ayhi <= ARM_Y_BAND[1], "arm vertices outside y band"
    assert axlo <= -0.43 and axhi >= 0.43, "arms must be horizontal along +/-X"
    assert abs(axlo + axhi) < 1e-6, "arms not symmetric"
    print("  exact X symmetry: %d asymmetric vertices (5 dp) -> OK" % asym)
    color_summary(b, st)
    return st


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        for chunk in iter(lambda: fh.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def mirror_outputs(chars_dir, script_path, only=None):
    if not MIRROR_ENABLED:
        print("[mirror] skipped (script not running from sky-hop-3d/tools)")
        return
    if os.path.abspath(chars_dir) != os.path.abspath(DEFAULT_CHARS_DIR):
        print("[mirror] skipped (custom --out-dir)")
        return
    os.makedirs(MIRROR_CHARS_DIR, exist_ok=True)
    os.makedirs(MIRROR_TOOLS_DIR, exist_ok=True)
    for name in (only or CHAR_NAMES):
        src = os.path.join(chars_dir, name + ".glb")
        dst = os.path.join(MIRROR_CHARS_DIR, name + ".glb")
        shutil.copyfile(src, dst)
        assert sha256(src) == sha256(dst), "GLB mirror mismatch: " + name
        print("[mirror] %s.glb -> %s (%d bytes, sha256 %s)"
              % (name, dst, os.path.getsize(dst), sha256(dst)[:16]))
    dst_script = os.path.join(MIRROR_TOOLS_DIR, os.path.basename(script_path))
    if os.path.abspath(script_path) != os.path.abspath(dst_script):
        shutil.copyfile(script_path, dst_script)
    print("[mirror] script -> %s (%d bytes)" % (dst_script, os.path.getsize(dst_script)))


BUILDERS = {
    "chaorenqiang": build_chaorenqiang,
    "bobi": build_bobi,
    "zhuzhuxia": build_zhuzhuxia,
}


def main(argv=None):
    ap = argparse.ArgumentParser(description="Build the 3 high-detail GG Bond character GLBs (stdlib only).")
    ap.add_argument("--out-dir", default=DEFAULT_CHARS_DIR, help="directory for the 3 .glb files")
    ap.add_argument("--verify-only", action="store_true", help="only re-read and verify the 3 default GLBs")
    ap.add_argument("--no-mirror", action="store_true", help="do not copy into _push2")
    ap.add_argument("--only", default=None, help="comma-separated character names to build/verify")
    args = ap.parse_args(argv)
    names = tuple(x.strip() for x in args.only.split(",")) if args.only else CHAR_NAMES
    assert all(n in CHAR_NAMES for n in names), "unknown character name"

    if args.verify_only:
        for name in names:
            st = parse_glb(os.path.join(args.out_dir, name + ".glb"))
            M.print_report(st, "VERIFY-ONLY " + name + ".glb")
        return 0

    results = {}
    for name in names:
        results[name] = finalize(name, BUILDERS[name], args.out_dir)
    if not args.no_mirror:
        mirror_outputs(args.out_dir, os.path.abspath(__file__), names)

    print("\n==================== FINAL SUMMARY ====================")
    for name in names:
        st = results[name]
        bmin, bmax = st["bbox_min"], st["bbox_max"]
        print("  %-14s %7d bytes | %5d verts | %5d tris | bbox min=(%.4f, %.4f, %.4f) max=(%.4f, %.4f, %.4f)"
              % (name + ".glb", st["size"], st["vertex_count"], st["triangle_count"],
                 bmin[0], bmin[1], bmin[2], bmax[0], bmax[1], bmax[2]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
