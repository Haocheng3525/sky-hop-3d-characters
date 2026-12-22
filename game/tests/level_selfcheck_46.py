#!/usr/bin/env python3
"""SH-07 46 关硬约束独立自检（不复用生成器的内部夹紧逻辑）。

读取 docs/01-levels-46.json，逐关核算：
- 画布边界、地面顶面区间、平台厚度 ≥16、moving 字段完整
- 相邻平台最坏水平间隙 ≤144 且 ≤0.75R(最坏上升高差)；最坏上升 ≤90
  （移动平台按 ±moveX/±moveY 最坏位移极值）
- 出生点站在实心静态平台上且不压尖刺
- 尖刺贴合平台顶面、两侧安全落脚区 ≥40、不贴近终点
- 星星不与尖刺拾取区重叠、不嵌入平台、满足保守可达判据
- 终点落在宽 ≥100 的静态平台顶面上
输出每关摘要与「合计失败项: N」，退出码 0 当且仅当 N=0。
"""
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "docs" / "01-levels-46.json"

# SH-02 终值 / SH-07 硬约束
VX, G, V0 = 240.0, 1500.0, 600.0
MAX_GAP, MAX_RISE = 144, 90
ENVELOPE = 0.75
PLAYER_W, PLAYER_H = 28, 34
CANVAS_W, CANVAS_H = 960, 540
PICKUP_R = 16
SAFE_SIDE = 40
MIN_THICK = 16
EXIT_MIN_W = 100
EXPECT_LEVELS = 46


def R(dy):
    disc = V0 ** 2 - 2 * G * dy
    if disc < 0:
        return 0.0
    return VX * (V0 + math.sqrt(disc)) / G


def mv(p, k):
    return p.get(k, 0)


def x_range(p):
    a = mv(p, "moveX")
    return (p["x"] - a, p["x"] + p["w"] + a)


def top_range(p):
    a = mv(p, "moveY")
    return (p["y"] - a, p["y"] + a)


def overlap(a, b):
    return not (a[2] <= b[0] or b[2] <= a[0] or a[3] <= b[1] or b[3] <= a[1])


def rect(p):
    return (p["x"], p["y"], p["x"] + p["w"], p["y"] + p["h"])


def check(lv):
    errs = []
    lid = lv["id"]
    plats, spikes, stars = lv["platforms"], lv["spikes"], lv["stars"]
    spawn, exitp = lv["spawn"], lv["exit"]
    level_w = lv.get("width", CANVAS_W)   # SH-13：每关自定义逻辑宽度

    # 0. SH-13 长距离 / 统一玩法 / 布局唯一口径
    if level_w < 2400:
        errs.append(f"关卡宽度 {level_w} < 2400（用户要求不要那么短的距离）")
    if lv.get("width") is None:
        errs.append("缺少 width 字段")
    if abs((plats[-1]["x"] + plats[-1]["w"]) - level_w) > 0.01:
        errs.append(f"width {level_w} 与末平台右端 {plats[-1]['x'] + plats[-1]['w']} 不一致")
    if any(p["type"] == "moving" for p in plats):
        errs.append("出现移动平台（统一玩法不应有新机制）")

    # 1. 边界 / 顶面 / 厚度 / moving 字段
    for i, p in enumerate(plats):
        lo, hi = x_range(p)
        if lo < 0 or hi > level_w:
            errs.append(f"P{i} 水平越界 [{lo},{hi}] (0..{level_w})")
        if p["y"] - mv(p, "moveY") < 0 or p["y"] + p["h"] + mv(p, "moveY") > CANVAS_H:
            errs.append(f"P{i} 垂直越界")
        if p["h"] < MIN_THICK:
            errs.append(f"P{i} 厚度 {p['h']} < {MIN_THICK}")
        if p["type"] == "ground" and not (420 <= p["y"] <= 480):
            errs.append(f"P{i} 地面顶面 y={p['y']} 不在 420..480")
        if p["type"] == "moving":
            for k in ("moveX", "moveY", "speed"):
                if k not in p:
                    errs.append(f"P{i} moving 缺少 {k}")
        if p["type"] not in ("ground", "floating", "moving"):
            errs.append(f"P{i} 未知 type {p['type']}")

    # 2. 相邻间隙 / 上升高差 / 0.75R 联合包络
    ordered = sorted(enumerate(plats), key=lambda t: t[1]["x"])
    gaps, rises, limits = [], [], []
    for (i, a), (j, b) in zip(ordered, ordered[1:]):
        gmax = (b["x"] + mv(b, "moveX")) - (a["x"] + a["w"] - mv(a, "moveX"))
        rmax = (a["y"] + mv(a, "moveY")) - (b["y"] - mv(b, "moveY"))
        lim = min(MAX_GAP, ENVELOPE * R(rmax))
        gaps.append(gmax)
        rises.append(rmax)
        limits.append(lim)
        if gmax > MAX_GAP:
            errs.append(f"P{i}->P{j} 最坏间隙 {gmax:g} > {MAX_GAP}")
        if rmax > MAX_RISE:
            errs.append(f"P{i}->P{j} 最坏上升 {rmax:g} > {MAX_RISE}")
        if gmax > lim:
            errs.append(f"P{i}->P{j} 超出 0.75R 包络：{gmax:g} > {lim:.1f}")

    # 3. 出生点
    sbox = (spawn["x"], spawn["y"], spawn["x"] + PLAYER_W, spawn["y"] + PLAYER_H)
    feet = spawn["y"] + PLAYER_H
    land = [i for i, p in enumerate(plats)
            if p["type"] in ("ground", "floating")
            and p["x"] <= spawn["x"] and spawn["x"] + PLAYER_W <= p["x"] + p["w"]
            and abs(feet - p["y"]) < 0.01]
    if not land:
        errs.append(f"出生点脚底 {feet:g} 未落在静态实心平台顶面")
    for k, sp in enumerate(spikes):
        if overlap(sbox, rect(sp)):
            errs.append(f"出生点与尖刺 S{k} 重叠")

    # 4. 尖刺
    safe_min = None
    for k, sp in enumerate(spikes):
        srect = rect(sp)
        host = [i for i, p in enumerate(plats)
                if abs((sp["y"] + sp["h"]) - p["y"]) < 0.01
                and sp["x"] >= p["x"] and sp["x"] + sp["w"] <= p["x"] + p["w"]]
        if not host:
            errs.append(f"尖刺 S{k} 未贴合平台顶面或越出平台")
        else:
            hp = plats[host[0]]
            left = sp["x"] - hp["x"]
            right = (hp["x"] + hp["w"]) - (sp["x"] + sp["w"])
            safe_min = min(left, right) if safe_min is None else min(safe_min, left, right)
            if left < SAFE_SIDE or right < SAFE_SIDE:
                errs.append(f"尖刺 S{k}@P{host[0]} 安全区不足 左{left}/右{right} < {SAFE_SIDE}")
        if abs(sp["x"] + sp["w"] / 2 - exitp["x"]) < 60:
            errs.append(f"尖刺 S{k} 距终点过近")

    # 5. 星星
    for k, st in enumerate(stars):
        sx, sy = st["x"], st["y"]
        sbox = (sx - PICKUP_R, sy - PICKUP_R, sx + PICKUP_R, sy + PICKUP_R)
        for j, sp in enumerate(spikes):
            if overlap(sbox, rect(sp)):
                errs.append(f"星星 T{k}({sx},{sy}) 与尖刺 S{j} 拾取区重叠")
        for i, p in enumerate(plats):
            lo, hi = x_range(p)
            if lo <= sx <= hi and p["y"] < sy < p["y"] + p["h"]:
                errs.append(f"星星 T{k}({sx},{sy}) 嵌入平台 P{i} 内部")
        ok_a = False
        for i, p in enumerate(plats):
            lo, hi = x_range(p)
            tmin, tmax = top_range(p)
            if lo <= sx <= hi and (tmin - MAX_RISE) <= sy <= (tmax + 10):
                ok_a = True
                break
        ok_b = False
        if not ok_a:
            for (i, a), (j, b) in zip(ordered, ordered[1:]):
                a_hi = a["x"] + a["w"] + mv(a, "moveX")
                b_lo = b["x"] - mv(b, "moveX")
                if a_hi <= sx <= b_lo:
                    gap = b_lo - a_hi
                    ref = max(a["y"] + mv(a, "moveY"), b["y"] + mv(b, "moveY"))
                    if gap <= MAX_GAP and sy >= ref - MAX_RISE:
                        ok_b = True
                        break
        if not (ok_a or ok_b):
            errs.append(f"星星 T{k}({sx},{sy}) 不满足保守可达判据")

    # 6. 终点
    ex, ey = exitp["x"], exitp["y"]
    ehost = [i for i, p in enumerate(plats)
             if p["type"] in ("ground", "floating")
             and p["x"] <= ex <= p["x"] + p["w"]
             and abs(ey - p["y"]) < 0.01 and p["w"] >= EXIT_MIN_W]
    if not ehost:
        errs.append(f"终点({ex},{ey}) 未落在宽 ≥{EXIT_MIN_W} 静态平台顶面")

    gmax = max(gaps) if gaps else 0
    rmax = max(rises) if rises else 0
    tightest = min((l - g for g, l in zip(gaps, limits)), default=0)
    print(f"L{lid:02d} {lv['name']:<10} 平台{len(plats)} 刺{len(spikes)} 星{len(stars)} "
          f"maxGap={gmax:g} maxRise={rmax:g} 最小包络余量={tightest:.1f} "
          f"尖刺最小安全区={safe_min if safe_min is not None else '-'} "
          f"落台P{land[0] if land else 'None'} 终点P{ehost[0] if ehost else 'None'}"
          + ("" if not errs else f"  [FAIL x{len(errs)}]"))
    for e in errs:
        print("   -", e)
    return len(errs)


def main():
    d = json.loads(DATA.read_text(encoding="utf-8"))
    levels = d["levels"]
    print("[CONFIG] SH-02终值 vx=240 g=1500 v0=600 | MAX_GAP=144 MAX_RISE=90 | 0.75R联合包络")
    print(f"[META] heightTemplates={len(d['meta']['heightTemplates'])} "
          f"widthProfiles={len(d['meta']['widthProfiles'])} "
          f"spikeStrategies={len(d['meta']['spikeStrategies'])} "
          f"starRoutes={len(d['meta']['starRoutes'])} | 统一玩法/逐关不同布局")
    if len(levels) != EXPECT_LEVELS:
        print(f"[FAIL] 关卡数 {len(levels)} != {EXPECT_LEVELS}")
    ids = [l["id"] for l in levels]
    if ids != list(range(1, EXPECT_LEVELS + 1)):
        print("[FAIL] id 序列不连续/非 1..46")
    names = [l["name"] for l in levels]
    if len(set(names)) != len(names):
        print("[FAIL] 关名有重复")
    # SH-13：玩法统一（hint 全关一致）+ 布局逐关不同
    hints = {l["hint"] for l in levels}
    if len(hints) != 1:
        print(f"[FAIL] hint 应全关一致（玩法统一），实际 {len(hints)} 种")
    shapes = [tuple((p["x"], p["y"], p["w"]) for p in l["platforms"]) for l in levels]
    if len(set(shapes)) != EXPECT_LEVELS:
        print(f"[FAIL] 平台序列有重复（每关都不要一样），实际 {len(set(shapes))} 种")
    layouts = d["meta"].get("perLevelLayout", [])
    sigs = [(x["heightTemplate"], x["widthProfile"], x["spikeStrategy"],
             x["starRoute"], x["phase"], x["platforms"], x["width"]) for x in layouts]
    if len(set(sigs)) != EXPECT_LEVELS:
        print(f"[FAIL] 布局签名有重复，实际 {len(set(sigs))} 种")
    print(f"[SH-13] 统一玩法 hint={len(hints)} 种 | 不同平台序列={len(set(shapes))}/{EXPECT_LEVELS} | 不同布局签名={len(set(sigs))}/{EXPECT_LEVELS}")
    total = (0 if len(levels) == EXPECT_LEVELS and ids == list(range(1, 47))
             and len(set(names)) == len(names) and len(hints) == 1
             and len(set(shapes)) == EXPECT_LEVELS and len(set(sigs)) == EXPECT_LEVELS else 1)
    for lv in levels:
        total += check(lv)
    print(f"\n合计失败项: {total}")
    print(f"总星数: {sum(len(l['stars']) for l in levels)}")
    sys.exit(1 if total else 0)


if __name__ == "__main__":
    main()
