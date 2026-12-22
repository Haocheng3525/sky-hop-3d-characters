#!/usr/bin/env python3
"""SH-13 长距离 · 统一玩法 · 每关不同布局 46 关参数化生成器（可复现、可重跑）。

用户口径（合并两条）：
  - 46 关、每关「玩法」完全一样：左右移动 + 跳跃 + 收集星星 + 躲尖刺 + 到红旗；
  - 「每个关卡都不要一样」：地形起伏、平台宽窄节奏、长度、尖刺分布、星星路线、关名逐关不同；
  - 「不要那么短的距离」：每关横向 2600~4600px（约 3~5 屏），13~25 个平台、12~24 次跳跃。

做法：统一机制不变（无移动平台、无章节新机制、hint 全关一致），
用 8 套高度模板 × 6 套宽度节奏 × 6 套尖刺策略 × 4 套星星路线 × 逐关相位/长度扰动
组合出 46 个互不相同的布局签名，并写入 meta.perLevelLayout 供自检核对。

物理口径仍为 SH-02 终值（vx=240, g=1500, v0=600），X-Y 逻辑平面不变，
3D 渲染层只补 Z 视觉深度并做横向卷轴相机跟随。
"""
import json
import math
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "docs" / "01-levels-46.json"

SEED = 20261219
VX, G, V0 = 240.0, 1500.0, 600.0
MAX_GAP, MAX_RISE = 144, 90
CANVAS_H = 540
PLAYER_W, PLAYER_H = 28, 34
SPIKE_W, SPIKE_H = 40, 20
SAFE_SIDE = 40
ENVELOPE = 0.75
GAP_MARGIN = 3
MIN_GAP = 30
FLOATING_H, GROUND_H = 40, 80
N_LEVELS = 46

HINT = "←/→ 或 A/D 移动，空格/W/↑ 跳跃；收集星星、避开尖刺，一路跳到终点红旗"

# ---- 8 套高度模板（相邻差 ≤1；用 pingpong 扩展成首尾衔接的周期） ----
HEIGHT_TEMPLATES = {
    "flat":     [0, 0, 1, 0],
    "wave":     [0, 1, 0, 1],
    "ascend":   [0, 1, 2, 3],
    "stair":    [0, 1, 2, 2, 3],
    "terrace":  [0, 1, 1, 2, 2, 3],
    "twinpeak": [0, 1, 2, 1, 0, 1],
    "valley":   [3, 2, 1, 0, 1, 2],
    "jagged":   [0, 1, 0, 1, 2, 1, 2, 1],
}
HEIGHT_KEYS = list(HEIGHT_TEMPLATES)
RISE_STEP = 20


def pingpong(p):
    return p + p[-2:0:-1]


# ---- 6 套平台宽度节奏 ----
WIDTH_PROFILES = ["even", "wide_narrow", "islands", "longrun", "funnel", "mixed"]
# ---- 6 套尖刺分布策略 ----
SPIKE_STRATEGIES = ["front", "even", "back", "pairs", "sparse", "dense"]
# ---- 4 套星星路线 ----
STAR_ROUTES = ["ground_heavy", "arc_heavy", "reward_heavy", "balanced"]

# 46 个互不相同的关卡名后半段
NAME_WORDS = [
    "晨曦", "微光", "浮云", "轻风", "浅滩", "初芒", "暖阳", "碎金",
    "锋影", "锐角", "细芒", "险沿", "窄径", "断刺", "刃隙", "霜刃",
    "潮汐", "摇篮", "摆尾", "涟漪", "漂砾", "缓舟", "浮栈", "远汀",
    "升岚", "落霞", "层阶", "起落", "垂星", "悬梯", "回响", "云阶",
    "织锦", "交叠", "静屿", "回廊", "交错", "叠翠",
    "连珠", "疾行", "密织", "追光", "叠浪", "穿林", "归途", "拾星",
]


def R(dy):
    disc = V0 ** 2 - 2 * G * dy
    return 0.0 if disc < 0 else VX * (V0 + math.sqrt(disc)) / G


def allowed_gap(rise):
    return min(MAX_GAP, ENVELOPE * R(rise)) - GAP_MARGIN


def width_for(profile, i, n, rng):
    t = i / max(1, n - 1)
    if profile == "even":
        return rng.choice([130, 140, 150])
    if profile == "wide_narrow":
        return [180, 105][i % 2]
    if profile == "islands":
        return 190 if i % 5 == 0 else rng.choice([95, 100, 110])
    if profile == "longrun":
        return rng.choice([190, 200, 210]) if t < 0.4 else rng.choice([115, 125, 135])
    if profile == "funnel":
        return int(200 - 90 * t) // 5 * 5
    return rng.choice([100, 120, 140, 160, 180])


def choose_spike_indices(strategy, n, want, rng):
    cand = list(range(1, n - 2))
    if not cand:
        return []
    if strategy == "front":
        cand = cand[:max(2, len(cand) // 2)]
    elif strategy == "back":
        cand = cand[len(cand) // 2:]
    elif strategy == "even":
        step = max(2, len(cand) // max(1, want))
        cand = cand[::step]
    elif strategy == "pairs":
        cand = [c for c in cand if c % 4 in (1, 3)]
    elif strategy == "sparse":
        cand = cand[::3]
    # dense 用全部候选
    rng.shuffle(cand)
    out = []
    for i in cand:
        if all(abs(i - j) > 1 for j in out):
            out.append(i)
        if len(out) >= want:
            break
    return out


def build_level(level_id):
    rng = random.Random(SEED + level_id * 104729)
    # 逐关不同的布局签名：模板轮换 + 相位 + 长度扰动
    ht = HEIGHT_KEYS[(level_id - 1) % len(HEIGHT_KEYS)]
    wp = WIDTH_PROFILES[(level_id * 5 + 1) % len(WIDTH_PROFILES)]
    ss = SPIKE_STRATEGIES[(level_id * 7 + 2) % len(SPIKE_STRATEGIES)]
    sr = STAR_ROUTES[(level_id * 3) % len(STAR_ROUTES)]
    period = pingpong(HEIGHT_TEMPLATES[ht])
    phase = (level_id * 3 + 1) % len(period)

    n = 14 + round((level_id - 1) * 9 / (N_LEVELS - 1)) + rng.randint(-1, 2)
    n = max(13, min(25, n))

    # 1) 平台顶面（模板 + 相位；首末强制地面 460）
    tops = [460 - RISE_STEP * period[(i + phase) % len(period)] for i in range(n)]
    tops[0], tops[-1] = 460, 460

    # 2) 宽度节奏 + 间隙（间隙随关数轻微放大，并做逐关独立扰动）
    widths = [width_for(wp, i, n, rng) for i in range(n)]
    gap_base = 42 + 12 * (level_id - 1) / (N_LEVELS - 1) + rng.uniform(-3, 3)
    gaps = [max(MIN_GAP, round(gap_base + rng.uniform(-6, 6))) for _ in range(n - 1)]

    # 3) 尖刺（策略化分布；承载平台加宽到 ≥140 保证两侧 ≥40 安全区）
    want_spikes = 2 + round((level_id - 1) * 7 / (N_LEVELS - 1))
    spike_idx = choose_spike_indices(ss, n, want_spikes, rng)
    for i in spike_idx:
        widths[i] = max(widths[i], 2 * SAFE_SIDE + SPIKE_W + 20)
    widths[0], widths[-1] = 200, 180

    # 4) 逐对夹紧到 0.75R 联合包络（在 tops/widths 最终确定后做）
    for i in range(n - 1):
        rise = tops[i] - tops[i + 1]
        lim = allowed_gap(max(0, rise))
        if gaps[i] > lim:
            gaps[i] = int(lim)
        if rise > MAX_RISE:
            tops[i + 1] = tops[i] - MAX_RISE
    gaps = [max(MIN_GAP, g) for g in gaps]

    # 5) 落 x 坐标
    xs = [0]
    for i in range(n - 1):
        xs.append(xs[i] + widths[i] + gaps[i])
    width = xs[-1] + widths[-1]

    platforms = []
    for i in range(n):
        is_ground = (i == 0 or i == n - 1)
        platforms.append(dict(x=xs[i], y=tops[i], w=widths[i],
                              h=GROUND_H if is_ground else FLOATING_H,
                              type="ground" if is_ground else "floating"))

    # 6) 尖刺
    spikes = []
    for i in spike_idx:
        p = platforms[i]
        sx = p["x"] + (p["w"] - SPIKE_W) // 2
        assert sx - p["x"] >= SAFE_SIDE and (p["x"] + p["w"]) - (sx + SPIKE_W) >= SAFE_SIDE
        spikes.append({"x": sx, "y": p["y"] - SPIKE_H, "w": SPIKE_W, "h": SPIKE_H})
    spiked = set(spike_idx)

    # 7) 星星路线（每关偏好不同，但收集规则完全一致）
    stars = []
    for i, p in enumerate(platforms):
        if i in spiked:
            continue
        stars.append({"x": p["x"] + min(45, p["w"] // 2), "y": p["y"] - 22})
        if sr == "ground_heavy" and p["w"] >= 140:
            stars.append({"x": p["x"] + p["w"] - 30, "y": p["y"] - 22})
        elif sr == "balanced" and p["w"] >= 160:
            stars.append({"x": p["x"] + p["w"] // 2, "y": p["y"] - 22})
    for sp in spikes:
        stars.append({"x": sp["x"] + sp["w"] // 2, "y": sp["y"] - 45})
        if sr == "reward_heavy":
            # 第二颗高位奖励星仍须落在保守可达判据（平台顶 -90 内）
            stars.append({"x": sp["x"] + sp["w"] // 2, "y": sp["y"] - 65})
    for i in range(n - 1):
        if sr != "arc_heavy" and i % 2:
            continue
        a, b = platforms[i], platforms[i + 1]
        ax, bx = a["x"] + a["w"], b["x"]
        if bx - ax >= 34:
            stars.append({"x": (ax + bx) // 2, "y": max(a["y"], b["y"]) - 40})

    exitp = {"x": platforms[-1]["x"] + platforms[-1]["w"] - 40,
             "y": platforms[-1]["y"]}
    spawn = {"x": platforms[0]["x"] + 40,
             "y": platforms[0]["y"] - PLAYER_H}

    layout = dict(heightTemplate=ht, widthProfile=wp, spikeStrategy=ss,
                  starRoute=sr, phase=phase, platforms=n, width=width,
                  spikes=len(spikes), stars=len(stars), jumps=n - 1)
    return dict(id=level_id, name=f"第{level_id:02d}关·{NAME_WORDS[level_id-1]}",
                hint=HINT, width=width, spawn=spawn, platforms=platforms,
                spikes=spikes, stars=stars, exit=exitp), layout


def main():
    built = [build_level(i) for i in range(1, N_LEVELS + 1)]
    levels = [b[0] for b in built]
    layouts = [b[1] for b in built]
    par = [round(40 + lv["width"] / 60) for lv in levels]

    # 布局唯一性断言：签名 + 平台 x/y/w 序列均不重复
    sigs = [(l["heightTemplate"], l["widthProfile"], l["spikeStrategy"],
             l["starRoute"], l["phase"], l["platforms"], l["width"]) for l in layouts]
    assert len(set(sigs)) == N_LEVELS, "存在重复的布局签名"
    shapes = [tuple((p["x"], p["y"], p["w"]) for p in lv["platforms"]) for lv in levels]
    assert len(set(shapes)) == N_LEVELS, "存在重复的平台序列"
    hint_set = {lv["hint"] for lv in levels}
    assert hint_set == {HINT}, "统一玩法 hint 必须全关一致"
    assert all(not any(p["type"] == "moving" for p in lv["platforms"]) for lv in levels), "不应有移动平台"

    data = {
        "meta": {
            "taskId": "SH-13",
            "role": "主理人（用户口径：46 关、玩法统一、每关不同、长距离）",
            "generator": "tests/gen_levels_long.py（固定种子 20261219，可重跑复现）",
            "designConvention": {
                "uniformGameplay": "全 46 关玩法完全一致：左右移动 + 跳跃 + 收集星星 + 躲尖刺 + 抵达红旗；无移动平台、无章节新机制；hint 全关一致",
                "distinctLayouts": "8 套高度模板 × 6 套宽度节奏 × 6 套尖刺策略 × 4 套星星路线 × 逐关相位/长度扰动，46 个布局签名与平台序列互不重复",
                "longDistance": "每关 width 2600~4600px（约 3~5 屏），13~25 个静态平台；相机横向跟随玩家",
                "coordinateSystem": "原点左上，y 向下 0..540；x 向右 0..level.width（不再是 0..960）；3D 渲染层只补 Z 视觉深度与相机平移，不改物理/判定",
                "width": "关卡逻辑宽度 = 末平台右端；stepPhysics 的 x 钳制上界与相机跟随范围均取 level.width",
                "spawn": "玩家左上角坐标；玩家 28×34，脚底 y = spawn.y + 34",
                "platform": "x,y 为矩形左上角，顶面 y = platform.y；静态，无 moving 字段",
                "spike": "40×20 矩形，底边与平台顶面重合；按 2 枚并排三角渲染，命中盒逐枚内收 [3,4,3,0]",
                "star": "星星中心点；扫掠线段到星心最近距 ≤16 判定，视觉半径 12",
                "exit": "终点旗杆底部中心点；触发盒 40×82"
            },
            "contract": {
                "source": "物理/判定终值以 sky-hop/docs/02-numeric-framework.md (SH-02) 为准；SH-13 遵循 D-01~D-08 并覆盖关卡范围",
                "canvas": [960, 540],
                "levelWidthRange": [min(l["width"] for l in levels), max(l["width"] for l in levels)],
                "tile": 40, "player": [28, 34],
                "vx": 240, "gravity": 1500, "jumpVelocity": 600, "jumpVy": -600,
                "jumpCutFactor": 0.5, "maxJumpHeightPx": 120, "airtimeSec": 0.80,
                "jumpSpanPx": 192, "safeGapPx": 144, "safeRisePx": 90,
                "jointEnvelope": "0.75*R(dy)，R(dy)=vx*(v0+sqrt(v0^2-2*g*dy))/g",
                "starPickupTolerance": 16, "starVisualRadius": 12,
                "spikeHitboxInset": [3, 4, 3, 0], "finishTrigger": [40, 82],
                "coyoteTimeSec": 0.10, "jumpBufferSec": 0.12
            },
            "uniformHint": HINT,
            "heightTemplates": HEIGHT_KEYS,
            "widthProfiles": WIDTH_PROFILES,
            "spikeStrategies": SPIKE_STRATEGIES,
            "starRoutes": STAR_ROUTES,
            "parFormula": "T_par = round(40 + width/60)",
            "parSeconds": par,
            "perLevelLayout": layouts
        },
        "levels": levels
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"generated {len(levels)} levels -> {OUT}")
    print(f"distinct layout signatures: {len(set(sigs))}/{N_LEVELS}, distinct platform sequences: {len(set(shapes))}/{N_LEVELS}")
    print(f"width range: {min(l['width'] for l in levels)} ~ {max(l['width'] for l in levels)} px")
    print(f"platforms: {min(len(l['platforms']) for l in levels)} ~ {max(len(l['platforms']) for l in levels)}")
    print(f"stars total: {sum(len(l['stars']) for l in levels)}")
    print(f"spikes total: {sum(len(l['spikes']) for l in levels)}")
    print(f"parSeconds: {par[0]} ~ {par[-1]}, sum {sum(par)}")
    print(f"moving platforms: {sum(1 for l in levels for p in l['platforms'] if p['type']=='moving')}")
    for i in (0, 1, 2, 22, 44, 45):
        print(f"  L{i+1:02d} {layouts[i]}")


if __name__ == "__main__":
    main()
