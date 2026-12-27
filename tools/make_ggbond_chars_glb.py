#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
make_ggbond_chars_glb.py
========================
Procedurally builds three playable 《猪猪侠》 characters for the three.js game 《拾星跃迁》:
  * chaorenqiang.glb  (超人强: blue + gold heroic pig, slicked-back gold hair, chest shield, cape)
  * bobi.glb          (波比: short chubby blue pig, dome hat, round blue punk glasses, bow tie)
  * zhuzhuxia.glb     (猪猪侠: red + gold + pink-white pig, red cap, ahoge, big snout)

Pure Python 3 standard library only (plus the local `make_nailong_glb.py` geometry helpers;
no numpy / no third-party packages).  Every output obeys the exact auto-skinning contract:
  * 1 scene -> 1 node("NailongRoot", identity) -> 1 mesh -> 1 primitive
  * POSITION / NORMAL / COLOR_0 as float32 vec3 (COLOR_0 in linear RGB), uint16 indices
  * PBR metallicRoughness, baseColorFactor [1,1,1,1], metallic 0.0, roughness 0.55, no textures
  * Y up, faces +Z, exact X mirror symmetry, feet at y=0, total height exactly 1.00
  * T-pose: all arm vertices inside y in [0.42, 0.52]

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
FLOAT, USHORT, UINT = 5126, 5123, 5125
ARRAY_BUFFER, ELEMENT_ARRAY_BUFFER = 34962, 34963

CHAR_NAMES = ("chaorenqiang", "bobi", "zhuzhuxia")

# --------------------------------------------------------------------------------------
# Extra geometry primitive: torus (used for Bobi's round glasses frames)
# --------------------------------------------------------------------------------------


def torus(center, major, minor, sectors=32, tube=10):
    """Torus lying in the XY plane (facing +Z), with smooth outward normals."""
    cx, cy, cz = center
    verts, norms, tris = [], [], []
    for i in range(sectors):
        th = 2.0 * math.pi * i / sectors
        ct, st = math.cos(th), math.sin(th)
        for j in range(tube):
            ph = 2.0 * math.pi * j / tube
            cp, sp = math.cos(ph), math.sin(ph)
            verts.append((cx + (major + minor * cp) * ct,
                          cy + (major + minor * cp) * st,
                          cz + minor * sp))
            norms.append((ct * cp, st * cp, sp))
    for i in range(sectors):
        i2 = (i + 1) % sectors
        for j in range(tube):
            j2 = (j + 1) % tube
            a = i * tube + j
            b = i2 * tube + j
            c = i2 * tube + j2
            d = i * tube + j2
            tris.append((a, b, c))
            tris.append((a, c, d))
    return verts, norms, tris


# --------------------------------------------------------------------------------------
# Character builder with per-palette colour accounting
# --------------------------------------------------------------------------------------


class CharBuilder(M.Builder):
    def __init__(self, palette):
        super().__init__()
        self.palette = palette          # name -> linear RGB tuple
        self.color_count = {k: 0 for k in palette}

    def part(self, name, geom, color, mirror=False, tag=None):
        lin = self.palette[color] if isinstance(color, str) else color
        self.add(name, geom, lin, tag=tag)
        if isinstance(color, str):
            self.color_count[color] += len(geom[0])
        if mirror:
            mv, mn, mt = M.mirror_part(geom[0], geom[1], geom[2])
            mirrored = (mv, mn, mt, geom[3]) if len(geom) > 3 else (mv, mn, mt)
            self.add(name + "_L", mirrored, lin, tag=tag)
            if isinstance(color, str):
                self.color_count[color] += len(mv)


def E(center, radii, sectors=22, rings=14, rotz=0.0):
    """Shortcut for a smooth ellipsoid."""
    return M.ellipsoid(center, radii, sectors, rings, rotz=rotz)


def C(c1, r1, c2, r2, sectors=18, cap=3, lat=3):
    """Shortcut for a rounded cone."""
    return M.rounded_cone(c1, r1, c2, r2, sectors=sectors, cap_rings=cap, lat_rings=lat)


def _bezier_tube(p0, pc, p2, r0, r1, stations=14, sectors=14):
    centers, radii = [], []
    for k in range(stations):
        t = k / (stations - 1.0)
        mt = 1.0 - t
        centers.append(tuple(mt * mt * p0[i] + 2.0 * mt * t * pc[i] + t * t * p2[i] for i in range(3)))
        radii.append(r0 + (r1 - r0) * t)
    return M.swept_tube(centers, radii, sectors=sectors)


# --------------------------------------------------------------------------------------
# 1) 超人强 chaorenqiang — tall, broad-shouldered blue + gold hero pig
# --------------------------------------------------------------------------------------


def build_chaorenqiang():
    pal = {
        "blue": M.hexlin("#2272E0"),
        "blue_dark": M.hexlin("#16479E"),
        "blue_light": M.hexlin("#4DA3FF"),
        "gold": M.hexlin("#FFC832"),
        "gold_light": M.hexlin("#FFE066"),
        "white": M.hexlin("#FFFFFF"),
        "skin": M.hexlin("#FFE0C6"),
        "pink": M.hexlin("#FF9EB5"),
        "nostril": M.hexlin("#7A3040"),
        "eye_dark": M.hexlin("#2A1A12"),
        "brow": M.hexlin("#5A3418"),
    }
    b = CharBuilder(pal)
    AY = 0.475  # arm centre height (design space; normalised to ~0.470 final)
    ARY = 0.047

    # legs + gold boots
    b.part("leg", E((0.115, 0.215, 0.0), (0.088, 0.115, 0.09), 22, 14), "blue", mirror=True)
    b.part("boot", E((0.115, 0.085, 0.035), (0.098, 0.085, 0.125), 26, 16), "gold", mirror=True)
    b.part("boot_sole", E((0.115, 0.018, 0.045), (0.100, 0.018, 0.125), 22, 12), "blue_dark", mirror=True)
    b.part("boot_cuff", E((0.115, 0.165, 0.0), (0.092, 0.022, 0.095), 22, 12), "gold_light", mirror=True)

    # broad torso + dark belt + gold shield emblem
    b.part("body_lower", E((0.0, 0.34, 0.0), (0.215, 0.16, 0.175), 28, 18), "blue")
    b.part("chest", E((0.0, 0.505, 0.0), (0.255, 0.165, 0.185), 30, 20), "blue")
    b.part("chest_panel", E((0.145, 0.505, 0.075), (0.085, 0.12, 0.105), 18, 12), "blue_light", mirror=True)
    b.part("belt", E((0.0, 0.325, 0.0), (0.222, 0.035, 0.182), 26, 12), "blue_dark")
    b.part("buckle", E((0.0, 0.325, 0.178), (0.048, 0.036, 0.022), 18, 10), "gold")
    b.part("shield", E((0.0, 0.535, 0.185), (0.082, 0.092, 0.028), 24, 14), "gold")
    b.part("shield_in", E((0.0, 0.535, 0.207), (0.052, 0.058, 0.016), 20, 12), "white")
    b.part("shield_core", E((0.0, 0.535, 0.219), (0.026, 0.028, 0.010), 14, 10), "gold_light")

    # white scarf + short blue cape
    b.part("scarf", E((0.0, 0.625, 0.0), (0.195, 0.042, 0.175), 26, 12), "white")
    # one smooth rounded cape body plus a slightly flared lower hem
    b.part("cape_main", E((0.0, 0.430, -0.215), (0.195, 0.170, 0.060), 28, 16), "blue_dark")
    b.part("cape_hem", E((0.0, 0.310, -0.235), (0.215, 0.090, 0.050), 26, 14), "blue")

    # pig head + snout + nostrils
    b.part("head", E((0.0, 0.755, 0.015), (0.195, 0.185, 0.185), 30, 20), "skin")
    b.part("ear", E((0.175, 0.825, -0.015), (0.045, 0.055, 0.030), 16, 10, rotz=-0.3), "pink", mirror=True)
    b.part("snout", E((0.0, 0.710, 0.175), (0.088, 0.056, 0.062), 24, 14), "pink")
    b.part("nostril", E((0.032, 0.713, 0.230), (0.012, 0.016, 0.010), 12, 8), "nostril", mirror=True)

    # big determined eyes
    b.part("eye_white", E((0.075, 0.790, 0.155), (0.042, 0.050, 0.030), 20, 14), "white", mirror=True)
    b.part("pupil", E((0.076, 0.788, 0.180), (0.026, 0.033, 0.022), 18, 12), "eye_dark", mirror=True)
    b.part("glint", E((0.068, 0.803, 0.199), (0.010, 0.010, 0.010), 10, 8), "white", mirror=True)
    b.part("brow", E((0.078, 0.850, 0.155), (0.048, 0.014, 0.018), 18, 10, rotz=0.22), "brow", mirror=True)

    # gold slicked-back hair: main cap + forehead bangs + swept crest
    b.part("hair_cap", E((0.0, 0.885, -0.015), (0.205, 0.105, 0.190), 30, 18), "gold")
    b.part("hair_bang_c", C((0.0, 0.930, 0.100), 0.038, (0.0, 0.895, 0.200), 0.008, 16, 3, 3), "gold_light")
    b.part("hair_bang_s", C((0.095, 0.935, 0.080), 0.035, (0.135, 0.900, 0.175), 0.008, 16, 3, 3), "gold", mirror=True)
    b.part("hair_crest", C((0.0, 0.955, -0.040), 0.055, (0.0, 1.005, -0.120), 0.010, 20, 4, 4), "gold")

    # T-pose arms: shoulder armour, blue arm, gold bracer, skin hand
    b.part("pauldron", E((0.250, AY, 0.0), (0.075, ARY, 0.078), 22, 12), "blue_dark", mirror=True, tag="arm")
    b.part("arm", E((0.325, AY, 0.005), (0.105, ARY, 0.060), 24, 14), "blue", mirror=True, tag="arm")
    b.part("bracer", E((0.405, AY, 0.006), (0.035, ARY, 0.062), 20, 12), "gold", mirror=True, tag="arm")
    b.part("hand", E((0.435, AY, 0.008), (0.048, ARY, 0.055), 20, 12), "skin", mirror=True, tag="arm")
    return b


# --------------------------------------------------------------------------------------
# 2) 波比 bobi — short, chubby blue pig with dome hat and round punk glasses
# --------------------------------------------------------------------------------------


def build_bobi():
    pal = {
        "blue": M.hexlin("#2A7DE1"),
        "blue_dark": M.hexlin("#154CA8"),
        "blue_light": M.hexlin("#8FCCFF"),
        "yellow": M.hexlin("#FFD42E"),
        "gold": M.hexlin("#FFB622"),
        "white": M.hexlin("#FFFFFF"),
        "skin": M.hexlin("#FFE1C8"),
        "pink": M.hexlin("#FF9EB5"),
        "nostril": M.hexlin("#7A3040"),
        "eye_dark": M.hexlin("#2A1A12"),
    }
    b = CharBuilder(pal)
    AY = 0.476  # compensate for the ~0.987 normalisation scale (hat pom at y ~1.013)
    ARY = 0.047

    # short stubby legs + yellow shoes
    b.part("leg", E((0.115, 0.095, 0.0), (0.090, 0.095, 0.095), 22, 12), "blue", mirror=True)
    b.part("shoe", E((0.120, 0.050, 0.040), (0.105, 0.050, 0.120), 24, 14), "yellow", mirror=True)
    b.part("shoe_toe", E((0.120, 0.035, 0.135), (0.075, 0.035, 0.040), 18, 10), "white", mirror=True)

    # big round belly + yellow bow tie + yellow belt
    b.part("body", E((0.0, 0.340, 0.0), (0.270, 0.215, 0.225), 32, 20), "blue")
    b.part("belly", E((0.0, 0.390, 0.175), (0.165, 0.125, 0.075), 24, 14), "blue_light")
    b.part("chest", E((0.0, 0.450, 0.0), (0.225, 0.120, 0.200), 26, 14), "blue")
    b.part("belt", E((0.0, 0.265, 0.0), (0.274, 0.035, 0.230), 26, 12), "yellow")
    b.part("buckle", E((0.0, 0.265, 0.228), (0.048, 0.036, 0.022), 18, 10), "gold")
    b.part("bow", E((0.055, 0.545, 0.165), (0.055, 0.042, 0.026), 18, 10), "yellow", mirror=True)
    b.part("bow_knot", E((0.0, 0.545, 0.180), (0.028, 0.030, 0.022), 14, 10), "gold")

    # round pig head + ears + snout
    b.part("head", E((0.0, 0.700, 0.020), (0.235, 0.195, 0.210), 30, 20), "skin")
    b.part("ear", E((0.200, 0.800, -0.020), (0.055, 0.070, 0.035), 16, 10, rotz=-0.35), "pink", mirror=True)
    b.part("snout", E((0.0, 0.655, 0.205), (0.095, 0.062, 0.065), 24, 14), "pink")
    b.part("nostril", E((0.035, 0.658, 0.262), (0.014, 0.018, 0.011), 12, 8), "nostril", mirror=True)

    # eyes behind the round glasses
    b.part("eye_white", E((0.105, 0.720, 0.185), (0.045, 0.050, 0.030), 20, 12), "white", mirror=True)
    b.part("lens", E((0.105, 0.720, 0.222), (0.055, 0.055, 0.008), 22, 12), "blue_light", mirror=True)
    b.part("pupil", E((0.105, 0.720, 0.232), (0.026, 0.032, 0.014), 18, 12), "eye_dark", mirror=True)
    b.part("glint", E((0.096, 0.733, 0.246), (0.009, 0.009, 0.009), 10, 8), "white", mirror=True)

    # iconic blue round glasses: frames, bridge, temples
    b.part("glasses_frame", torus((0.105, 0.720, 0.225), 0.062, 0.011, 30, 10), "blue_dark", mirror=True)
    b.part("glasses_bridge", E((0.0, 0.720, 0.225), (0.048, 0.011, 0.011), 14, 10), "blue_dark")
    b.part("glasses_temple", C((0.165, 0.720, 0.225), 0.011, (0.225, 0.720, 0.025), 0.010, 12, 2, 3),
           "blue_dark", mirror=True)

    # curly blue hair peeking out under the hat
    for i, (x, y, z, r) in enumerate((
            (0.200, 0.820, 0.050, 0.048),
            (0.225, 0.775, -0.020, 0.050),
            (0.180, 0.810, -0.150, 0.045),
            (0.110, 0.830, -0.200, 0.045),
            (0.165, 0.850, 0.100, 0.040))):
        b.part("curl_%d" % i, E((x, y, z), (r, r, r), 16, 10), "blue_dark", mirror=True)
    b.part("curl_back", E((0.0, 0.830, -0.215), (0.045, 0.045, 0.045), 16, 10), "blue_dark")

    # blue dome hat + brim + yellow pom
    b.part("hat_brim", E((0.0, 0.822, -0.010), (0.260, 0.022, 0.240), 28, 10), "blue_dark")
    b.part("hat_dome", E((0.0, 0.900, -0.015), (0.240, 0.095, 0.230), 30, 16), "blue")
    b.part("hat_pom", E((0.0, 0.995, -0.015), (0.018, 0.018, 0.018), 12, 8), "gold")

    # T-pose short arms
    b.part("arm", E((0.300, AY, 0.005), (0.115, ARY, 0.062), 24, 14), "blue", mirror=True, tag="arm")
    b.part("cuff", E((0.385, AY, 0.006), (0.025, ARY, 0.062), 18, 10), "yellow", mirror=True, tag="arm")
    b.part("hand", E((0.412, AY, 0.008), (0.050, ARY, 0.055), 20, 12), "skin", mirror=True, tag="arm")
    return b


# --------------------------------------------------------------------------------------
# 3) 猪猪侠 zhuzhuxia — pink-white round pig in red jumpsuit with yellow trim
# --------------------------------------------------------------------------------------


def build_zhuzhuxia():
    pal = {
        "red": M.hexlin("#E8352E"),
        "red_dark": M.hexlin("#B91E1C"),
        "gold": M.hexlin("#FFD22E"),
        "gold_light": M.hexlin("#FFE875"),
        "skin": M.hexlin("#FFE3D2"),
        "pink": M.hexlin("#FF9DB4"),
        "nostril": M.hexlin("#7A2C3E"),
        "eye_dark": M.hexlin("#2B1B12"),
        "brow": M.hexlin("#4A2B18"),
        "white": M.hexlin("#FFFFFF"),
        "hair": M.hexlin("#3A2418"),
    }
    b = CharBuilder(pal)
    AY = 0.488  # compensate for the ~0.964 normalisation scale (ahoge top ~1.037)
    ARY = 0.048

    # short legs + red shoes + yellow boot trim
    b.part("leg", E((0.105, 0.115, 0.0), (0.086, 0.115, 0.090), 26, 16), "red", mirror=True)
    b.part("foot", E((0.110, 0.050, 0.040), (0.097, 0.050, 0.115), 28, 16), "red", mirror=True)
    b.part("boot_trim", E((0.110, 0.095, 0.010), (0.092, 0.025, 0.095), 26, 12), "gold", mirror=True)

    # red jumpsuit + yellow belt + gold chest badge
    b.part("body_lower", E((0.0, 0.320, 0.0), (0.225, 0.175, 0.190), 34, 22), "red")
    b.part("chest", E((0.0, 0.460, 0.0), (0.205, 0.130, 0.175), 32, 20), "red")
    b.part("belt", E((0.0, 0.295, 0.0), (0.230, 0.032, 0.195), 26, 12), "gold")
    b.part("buckle", E((0.0, 0.295, 0.192), (0.045, 0.034, 0.018), 18, 10), "gold_light")
    b.part("badge", E((0.0, 0.490, 0.170), (0.065, 0.065, 0.024), 22, 14), "gold")
    b.part("badge_core", E((0.0, 0.490, 0.190), (0.036, 0.036, 0.012), 16, 10), "red")

    # big round pig head + ears + big pink snout
    b.part("head", E((0.0, 0.725, 0.010), (0.240, 0.210, 0.220), 38, 24), "skin")
    b.part("ear", E((0.200, 0.865, -0.010), (0.065, 0.068, 0.035), 22, 12, rotz=-0.35), "skin", mirror=True)
    b.part("ear_in", E((0.200, 0.865, 0.018), (0.042, 0.045, 0.015), 14, 10, rotz=-0.35), "pink", mirror=True)
    b.part("snout", E((0.0, 0.660, 0.205), (0.112, 0.075, 0.080), 34, 20), "pink")
    b.part("nostril", E((0.042, 0.663, 0.276), (0.018, 0.024, 0.012), 14, 10), "nostril", mirror=True)

    # big round eyes + glints + brows
    b.part("eye_white", E((0.095, 0.755, 0.185), (0.058, 0.065, 0.038), 28, 18), "white", mirror=True)
    b.part("pupil", E((0.096, 0.752, 0.215), (0.036, 0.044, 0.024), 24, 16), "eye_dark", mirror=True)
    b.part("glint", E((0.084, 0.770, 0.238), (0.013, 0.013, 0.013), 12, 8), "white", mirror=True)
    b.part("glint_small", E((0.110, 0.735, 0.236), (0.006, 0.006, 0.006), 10, 8), "white", mirror=True)
    b.part("brow", E((0.095, 0.835, 0.175), (0.045, 0.013, 0.018), 16, 10, rotz=0.12), "brow", mirror=True)

    # red little cap + brim + gold cap badge + iconic upward-curling ahoge
    b.part("cap", E((0.0, 0.900, -0.015), (0.225, 0.078, 0.210), 34, 20), "red")
    b.part("cap_brim", E((0.0, 0.870, 0.145), (0.160, 0.025, 0.095), 24, 10), "red_dark")
    b.part("cap_badge", E((0.0, 0.935, 0.165), (0.038, 0.038, 0.018), 16, 10), "gold")
    b.part("ahoge", _bezier_tube((0.0, 0.950, -0.030), (0.0, 1.060, -0.020),
                                 (0.0, 1.010, 0.075), 0.026, 0.008, stations=18, sectors=18),
           "hair")

    # T-pose short arms + yellow cuffs + skin hands
    b.part("arm", E((0.295, AY, 0.005), (0.110, ARY, 0.062), 28, 16), "red", mirror=True, tag="arm")
    b.part("cuff", E((0.375, AY, 0.006), (0.026, ARY, 0.062), 18, 10), "gold", mirror=True, tag="arm")
    b.part("hand", E((0.410, AY, 0.008), (0.050, ARY, 0.055), 24, 14), "skin", mirror=True, tag="arm")
    return b


BUILDERS = {
    "chaorenqiang": build_chaorenqiang,
    "bobi": build_bobi,
    "zhuzhuxia": build_zhuzhuxia,
}

# --------------------------------------------------------------------------------------
# GLB encoding / verification (same contract as make_nailong_glb.py, roughness 0.55)
# --------------------------------------------------------------------------------------


def build_glb_bytes(pos, nrm, col, idx):
    pos_bytes = struct.pack("<%df" % (len(pos) * 3), *[c for v in pos for c in v])
    nrm_bytes = struct.pack("<%df" % (len(nrm) * 3), *[c for v in nrm for c in v])
    col_bytes = struct.pack("<%df" % (len(col) * 3), *[c for v in col for c in v])
    vcount = len(pos)
    if vcount < 65536:
        idx_fmt, idx_comp = "<%dH", USHORT
    else:
        idx_fmt, idx_comp = "<%dI", UINT
    idx_bytes = struct.pack(idx_fmt % len(idx), *idx)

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
        ax, ay, az = pos[ia]
        ux, uy, uz = pos[ib][0] - ax, pos[ib][1] - ay, pos[ib][2] - az
        vx, vy, vz = pos[ic][0] - ax, pos[ic][1] - ay, pos[ic][2] - az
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
        counts[_hex_of_linear(lin)] = b.color_count.get(name, 0)
    # include any gradient / unnamed colours actually present in COLOR_0
    remainder = st["vertex_count"] - sum(counts.values())
    if remainder > 0:
        counts["(gradient/other)"] = remainder
    top = sorted(counts.items(), key=lambda kv: -kv[1])
    print("  colour distribution (linear COLOR_0 -> sRGB hex, by vertex count):")
    for hx, cnt in top[:10]:
        print("    %-18s %6d vertices  (%.1f%%)" % (hx, cnt, 100.0 * cnt / st["vertex_count"]))


def finalize(name, b, out_dir):
    pos, nrm, col, idx = b.pos, b.nrm, b.col, b.idx
    xs, ys = [p[0] for p in pos], [p[1] for p in pos]
    pre_min_y, pre_max_y = min(ys), max(ys)
    pre_cx = 0.5 * (min(xs) + max(xs))
    scale = 1.0 / (pre_max_y - pre_min_y)
    pos = [((x - pre_cx) * scale, (y - pre_min_y) * scale, z) for (x, y, z) in pos]
    nnrm = []
    for nx, ny, nz in nrm:
        ln = math.sqrt(nx * nx + ny * ny + nz * nz)
        nnrm.append((nx / ln, ny / ln, nz / ln))
    nrm = nnrm
    print("\n[%s] raw parts=%d vertices=%d triangles=%d  pre minY=%.6f maxY=%.6f  scale=%.6f"
          % (name, len(b.parts), len(pos), len(idx) // 3, pre_min_y, pre_max_y, scale))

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
    assert 8000 <= st["vertex_count"] <= 25000, "vertex budget 8k-25k exceeded"
    assert 500 * 1024 <= st["size"] <= 2 * 1024 * 1024, "file size must be 0.5-2 MB"

    # exact X mirror symmetry check (vertex set)
    vset = set((round(p[0], 5), round(p[1], 5), round(p[2], 5)) for p in st["pos"])
    asym = sum(1 for (x, y, z) in vset if (-x, y, z) not in vset)
    assert asym == 0, "%d asymmetric vertices" % asym

    aylo, ayhi = M.vertex_ranges_y(st["pos"], b.tags["arm"])
    axlo, axhi, _, _ = M.vertex_ranges_xz(st["pos"], b.tags["arm"])
    n_arm = sum(c for _, c in b.tags["arm"])
    print("  arm vertices: %d   y range [%.4f, %.4f]   x range [%.4f, %.4f]  -> in [0.42,0.52] OK"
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


def mirror_outputs(chars_dir, script_path):
    if not MIRROR_ENABLED:
        print("[mirror] skipped (script not running from sky-hop-3d/tools)")
        return
    if os.path.abspath(chars_dir) != os.path.abspath(DEFAULT_CHARS_DIR):
        print("[mirror] skipped (custom --out-dir)")
        return
    os.makedirs(MIRROR_CHARS_DIR, exist_ok=True)
    os.makedirs(MIRROR_TOOLS_DIR, exist_ok=True)
    for name in CHAR_NAMES:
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


def main(argv=None):
    ap = argparse.ArgumentParser(description="Build the 3 GG Bond character GLBs (stdlib only).")
    ap.add_argument("--out-dir", default=DEFAULT_CHARS_DIR, help="directory for the 3 .glb files")
    ap.add_argument("--verify-only", action="store_true", help="only re-read and verify the 3 default GLBs")
    ap.add_argument("--no-mirror", action="store_true", help="do not copy into _push2")
    args = ap.parse_args(argv)

    if args.verify_only:
        for name in CHAR_NAMES:
            st = parse_glb(os.path.join(args.out_dir, name + ".glb"))
            M.print_report(st, "VERIFY-ONLY " + name + ".glb")
        return 0

    results = {}
    for name in CHAR_NAMES:
        b = BUILDERS[name]()
        results[name] = finalize(name, b, args.out_dir)
    if not args.no_mirror:
        mirror_outputs(args.out_dir, os.path.abspath(__file__))

    print("\n==================== FINAL SUMMARY ====================")
    for name in CHAR_NAMES:
        st = results[name]
        bmin, bmax = st["bbox_min"], st["bbox_max"]
        print("  %-14s %7d bytes | %5d verts | %5d tris | bbox min=(%.4f, %.4f, %.4f) max=(%.4f, %.4f, %.4f)"
              % (name + ".glb", st["size"], st["vertex_count"], st["triangle_count"],
                 bmin[0], bmin[1], bmin[2], bmax[0], bmax[1], bmax[2]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
